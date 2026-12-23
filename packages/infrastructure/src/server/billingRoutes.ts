import { getActiveOrganizationMembership, resolveActiveOrganizationMembership } from "./organizationAccess";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Express, Request, Response } from "express";
import express from "express";
import { adminFirestore } from "./firebaseRuntime";
import { authenticateServerUser, type AuthenticatedRequest } from "./rbacMiddleware";
import { activeEntitlement, configuredBillingPlan, configuredPlans, learnerUsage, publishedUsage, workspaceKey, type Workspace } from "./entitlements";
import { ensureFreeMonthlyGrant } from "./credits";
import { consumeSharedRateLimit } from "./aiSharedStore";
import { paymentConfig } from "./paymentCredentials";
import { sharedAccounts } from './sharedAccount';

const ORDERS = "billingOrders";
const EVENTS = "billingWebhookEvents";
const CREDIT_LEDGER = "billingCreditLedger";
const ORGANIZATIONS = "organizations";
const MEMBERS = "members";
const TENANT_CONTROLS = "platformTenantControls";
const SUBSCRIPTIONS = "billingSubscriptions";
const SUBSCRIPTION_REQUESTS = "billingSubscriptionRequests";

async function planIds(): Promise<Record<string, string>> {
  const settings = await paymentConfig("live");
  return { creator: settings.creatorPlanId, academy: settings.academyPlanId };
}

async function razorpayApi(
  path: string,
  method: "POST" | "PATCH",
  body: Record<string, unknown>,
) {
  const { keyId, keySecret } = await config();
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (!response.ok || !data.id)
    throw new Error(
      String(data.error?.description || "RAZORPAY_SUBSCRIPTION_REQUEST_FAILED"),
    );
  return { ...data, id: String(data.id), keyId };
}

async function validateRazorpayPlan(
  providerPlanId: string,
  amountPaise: number,
) {
  const { keyId, keySecret } = await config();
  const response = await fetch(
    `https://api.razorpay.com/v1/plans/${encodeURIComponent(providerPlanId)}`,
    {
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
      },
    },
  );
  const data = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (
    !response.ok ||
    Number(data.item?.amount) !== amountPaise ||
    data.item?.currency !== "INR" ||
    data.period !== "monthly" ||
    Number(data.interval) !== 1
  )
    throw new Error("RAZORPAY_PLAN_CONFIGURATION_MISMATCH");
}

interface CreditPack {
  id: string;
  label: string;
  credits: number;
  amountPaise: number;
}

function creditPacks(): CreditPack[] {
  const defaultPack: CreditPack[] = [
    {
      id: "topup-100",
      label: "100 AI credits",
      credits: 100,
      amountPaise: 29900,
    },
  ];
  try {
    const value = JSON.parse(
      process.env.BILLING_CREDIT_PACKS_JSON || JSON.stringify(defaultPack),
    );
    return Array.isArray(value)
      ? value
          .filter(
            (pack) =>
              typeof pack?.id === "string" &&
              typeof pack?.label === "string" &&
              Number.isInteger(pack?.credits) &&
              pack.credits > 0 &&
              Number.isInteger(pack?.amountPaise) &&
              pack.amountPaise >= 100,
          )
          .map((pack) => ({
            id: pack.id,
            label: pack.label,
            credits: pack.credits,
            amountPaise: pack.amountPaise,
          }))
      : defaultPack;
  } catch {
    return defaultPack;
  }
}

function ownerWorkspace(owner: CreditOwner): Workspace {
  return { kind: owner.kind, id: owner.id };
}

async function mayManageBilling(
  actor: NonNullable<AuthenticatedRequest["user"]>,
  owner: CreditOwner,
) {
  if (owner.kind === "individual")
    return (
      actor.uid === owner.id &&
      (actor.role === "individual_creator" || actor.role === 'individual_learner' || actor.isPlatformAdmin === true)
    );
  if (actor.isPlatformAdmin) return true;
  const member = await getActiveOrganizationMembership(owner.id, actor);
  return member?.role === "organization_admin";
}

async function applySubscriptionEvent(payload: any) {
  const entity = payload?.payload?.subscription?.entity;
  const id = String(entity?.id || "");
  if (!id) throw new Error("SUBSCRIPTION_ID_MISSING");
  const requestRef = adminFirestore.collection(SUBSCRIPTION_REQUESTS).doc(id);
  const request = await requestRef.get();
  if (!request.exists) throw new Error("UNKNOWN_SUBSCRIPTION");
  const purchase = request.data()!;
  const owner = purchase.owner as CreditOwner;
  const ownerRef = adminFirestore
    .collection(SUBSCRIPTIONS)
    .doc(workspaceKey(ownerWorkspace(owner)));
  const event = String(payload.event || "");
  const providerPlanId = String(entity.plan_id || "");
  const configuredPlanIds = await planIds();
  const mappedPlan = Object.entries(configuredPlanIds).find(
    ([, value]) => value && value === providerPlanId,
  )?.[0];
  if (event === "subscription.charged") {
    const priorSubscription = await ownerRef.get();
    if (
      !mappedPlan ||
      (purchase.planId !== mappedPlan &&
        priorSubscription.data()?.pendingPlanId !== mappedPlan &&
        priorSubscription.data()?.planId !== mappedPlan)
    )
      throw new Error("SUBSCRIPTION_PLAN_MISMATCH");
    const payment = payload?.payload?.payment?.entity;
    const paymentId = String(payment?.id || "");
    const currentStart = Number(entity.current_start || 0) * 1000;
    const currentEnd = Number(entity.current_end || 0) * 1000;
    if (
      !paymentId ||
      !currentStart ||
      currentEnd <= currentStart ||
      currentEnd <= Date.now()
    )
      throw new Error("INVALID_SUBSCRIPTION_CHARGE");
    const plan = await configuredBillingPlan(mappedPlan);
    const chargeRef = adminFirestore
      .collection("billingSubscriptionCharges")
      .doc(`${id}_${currentStart}`);
    const balanceRef =
      owner.kind === "organization"
        ? adminFirestore.collection(TENANT_CONTROLS).doc(owner.id)
        : adminFirestore.collection("users").doc(owner.id);
    await adminFirestore.runTransaction(async (tx) => {
      const [charge, subscription, balance] = await Promise.all([
        tx.get(chargeRef),
        tx.get(ownerRef),
        tx.get(balanceRef),
      ]);
      if (charge.exists) return;
      const current = subscription.data();
      if (Number(current?.currentStart || 0) > currentStart) return;
      if (
        current?.razorpaySubscriptionId &&
        current.razorpaySubscriptionId !== id &&
        current.status === "active"
      )
        throw new Error("ANOTHER_SUBSCRIPTION_ACTIVE");

      const previousMonthly = Number(balance.data()?.monthlyCreditBalance || 0);
      const oldCredits = Number(
        balance.data()?.[
          owner.kind === "organization" ? "creditBalance" : "credits"
        ] || 0,
      );
      const nextCredits =
        Math.max(0, oldCredits - previousMonthly) +
        Number(plan.monthlyCredits || 0);
      const now = Date.now();
      tx.set(
        balanceRef,
        owner.kind === "organization"
          ? {
              creditBalance: nextCredits,
              monthlyCreditBalance: plan.monthlyCredits || 0,
              monthlyCreditExpiresAt: currentEnd,
              updatedAt: now,
            }
          : {
              credits: nextCredits,
              monthlyCreditBalance: plan.monthlyCredits || 0,
              monthlyCreditExpiresAt: currentEnd,
              subscriptionTier: mappedPlan,
              subscriptionRenewalDate: new Date(currentEnd).toISOString(),
              updatedAt: new Date(now).toISOString(),
            },
        { merge: true },
      );
      tx.set(
        ownerRef,
        {
          owner,
          planId: mappedPlan,
          pendingPlanId: null,
          pendingCheckoutAt: null,
          pendingCheckoutId: null,
          status: "active",
          razorpaySubscriptionId: id,
          currentStart,
          currentEnd,
          monthlyRemaining: plan.monthlyCredits || 0,
          updatedAt: now,
        },
        { merge: true },
      );
      tx.create(chargeRef, {
        subscriptionId: id,
        paymentId,
        planId: mappedPlan,
        owner,
        currentStart,
        currentEnd,
        createdAt: now,
      });
      tx.create(
        adminFirestore.collection(CREDIT_LEDGER).doc(`monthly_${paymentId}`),
        {
          type: "recurring_plan_credit",
          owner,
          paymentId,
          credits: plan.monthlyCredits,
          balanceAfter: nextCredits,
          createdAt: now,
          periodStart: currentStart,
          periodEnd: currentEnd,
        },
      );
      tx.set(
        requestRef,
        { status: "active", planId: mappedPlan, updatedAt: now },
        { merge: true },
      );
    });
    return;
  }
  if (
    ![
      "subscription.authenticated",
      "subscription.activated",
      "subscription.pending",
      "subscription.halted",
      "subscription.cancelled",
      "subscription.completed",
      "subscription.expired",
      "subscription.updated",
    ].includes(event)
  )
    return;
  await adminFirestore.runTransaction(async (tx) => {
    const current = await tx.get(ownerRef);
    if (current.data()?.razorpaySubscriptionId !== id) {
      tx.set(
        requestRef,
        { providerStatus: String(entity.status || ""), updatedAt: Date.now() },
        { merge: true },
      );
      return;
    }
    const now = Date.now();
    if (
      Number(entity.current_end || 0) * 1000 <
      Number(current.data()?.currentStart || 0)
    )
      return;
    const status =
      event === "subscription.halted" ||
      event === "subscription.cancelled" ||
      event === "subscription.completed" ||
      event === "subscription.expired"
        ? "inactive"
        : current.data()?.status;
    const pendingPlanId = current.data()?.pendingPlanId;
    tx.set(
      ownerRef,
      {
        status,
        providerStatus: String(entity.status || ""),
        ...(event === "subscription.cancelled"
          ? { cancelAtPeriodEnd: false }
          : {}),
        ...(pendingPlanId && entity.plan_id === configuredPlanIds[pendingPlanId]
          ? { pendingPlanId: null }
          : {}),
        updatedAt: now,
      },
      { merge: true },
    );
    tx.set(
      requestRef,
      { providerStatus: String(entity.status || ""), updatedAt: now },
      { merge: true },
    );
  });
}

async function config() {
  const { keyId, keySecret } = await paymentConfig("live");
  if (!keyId || !keySecret) throw new Error("RAZORPAY_NOT_CONFIGURED");
  return { keyId, keySecret };
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

async function razorpayOrder(input: {
  amount: number;
  receipt: string;
  notes: Record<string, string>;
}) {
  const { keyId, keySecret } = await config();
  const response = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: input.amount,
      currency: "INR",
      receipt: input.receipt,
      notes: input.notes,
    }),
  });
  const data = (await response.json().catch(() => ({}))) as {
    id?: string;
    error?: { description?: string };
  };
  if (!response.ok || !data.id)
    throw new Error(data.error?.description || "RAZORPAY_ORDER_FAILED");
  return { id: data.id, keyId };
}

type CreditOwner =
  | { kind: "individual"; id: string; label: string }
  | { kind: "organization"; id: string; label: string };

async function resolveCreditOwner(
  uid: string,
  email?: string,
): Promise<CreditOwner> {
  const membership = await resolveActiveOrganizationMembership({ uid, email });
  return membership
    ? { kind: "organization", id: membership.orgId, label: membership.name }
    : { kind: "individual", id: uid, label: "Personal account" };
}

async function resolveBillingOwner(
  req: AuthenticatedRequest,
): Promise<CreditOwner> {
  const requestedOrganizationId = String(
    req.query.orgId || req.body?.organizationId || "",
  ).trim();
  if (!requestedOrganizationId) {
    const owner = await resolveCreditOwner(req.user!.uid, req.user!.email);
    if (!(await mayManageBilling(req.user!, owner))) throw new Error('BILLING_ACCESS_DENIED');
    return owner;
  }
  const organization = await adminFirestore
    .collection(ORGANIZATIONS)
    .doc(requestedOrganizationId)
    .get();
  if (!organization.exists) throw new Error("ORGANIZATION_NOT_FOUND");
  const owner: CreditOwner = {
    kind: "organization",
    id: organization.id,
    label: String(organization.data()?.name || "Organization"),
  };
  if (!(await mayManageBilling(req.user!, owner)))
    throw new Error("BILLING_ACCESS_DENIED");
  return owner;
}

async function creditOwnerBalance(owner: CreditOwner): Promise<number> {
  const ref =
    owner.kind === "organization"
      ? adminFirestore.collection(TENANT_CONTROLS).doc(owner.id)
      : adminFirestore.collection("users").doc(owner.id);
  const snapshot = await ref.get();
  const data = snapshot.data();
  const total = Number(
    data?.[owner.kind === "organization" ? "creditBalance" : "credits"] || 0,
  );
  return Math.max(
    0,
    total -
      (Number(data?.monthlyCreditExpiresAt || 0) <= Date.now()
        ? Number(data?.monthlyCreditBalance || 0)
        : 0),
  );
}

async function fulfilOrder(
  razorpayOrderId: string,
  paymentId: string,
  source: "webhook" | "verified_callback",
) {
  const orderRef = adminFirestore.collection(ORDERS).doc(razorpayOrderId);
  await adminFirestore.runTransaction(async (transaction) => {
    const orderSnap = await transaction.get(orderRef);
    if (!orderSnap.exists) throw new Error("BILLING_ORDER_NOT_FOUND");
    const order = orderSnap.data()!;
    if (order.fulfilledAt) return;
    const owner = order.owner as CreditOwner | undefined;
    if (!owner?.id || !owner?.kind) throw new Error("BILLING_OWNER_NOT_FOUND");
    const balanceRef =
      owner.kind === "organization"
        ? adminFirestore.collection(TENANT_CONTROLS).doc(owner.id)
        : adminFirestore.collection("users").doc(owner.id);
    const balanceSnap = await transaction.get(balanceRef);
    const balanceData = balanceSnap.data();
    const expiredMonthly =
      Number(balanceData?.monthlyCreditExpiresAt || 0) <= Date.now()
        ? Number(balanceData?.monthlyCreditBalance || 0)
        : 0;
    const credits =
      Math.max(
        0,
        Number(
          balanceData?.[
            owner.kind === "organization" ? "creditBalance" : "credits"
          ] || 0,
        ) - expiredMonthly,
      ) + Number(order.credits || 0);
    const now = Date.now();
    transaction.set(
      balanceRef,
      owner.kind === "organization"
        ? {
            organizationId: owner.id,
            creditBalance: credits,
            ...(expiredMonthly ? { monthlyCreditBalance: 0 } : {}),
            updatedAt: now,
          }
        : {
            credits,
            ...(expiredMonthly ? { monthlyCreditBalance: 0 } : {}),
            updatedAt: new Date(now).toISOString(),
          },
      { merge: true },
    );
    transaction.update(orderRef, {
      status: "captured",
      paymentId,
      fulfilledAt: now,
      fulfilmentSource: source,
      updatedAt: now,
    });
    transaction.set(
      adminFirestore
        .collection(CREDIT_LEDGER)
        .doc(`bcl_${randomUUID().replaceAll("-", "")}`),
      {
        userId: order.userId,
        owner,
        orderId: razorpayOrderId,
        paymentId,
        credits: order.credits,
        balanceAfter: credits,
        createdAt: now,
        source,
        type: "purchased_credit",
        expiresAt: now + 365 * 24 * 60 * 60 * 1000,
      },
    );
  });
}

export function registerRazorpayWebhookRoute(app: Express) {
  app.post(
    "/api/billing/razorpay/webhook",
    express.raw({ type: "application/json" }),
    async (req: Request, res: Response) => {
      const signature = String(req.header("x-razorpay-signature") || "");
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from("");
      try {
        const secret = (await paymentConfig("live")).webhookSecret;
        if (!secret || !signature || !rawBody.length)
          return res.status(400).json({ error: "INVALID_WEBHOOK" });
        const expected = createHmac("sha256", secret)
          .update(rawBody)
          .digest("hex");
        if (!safeEqual(expected, signature))
          return res.status(401).json({ error: "INVALID_WEBHOOK_SIGNATURE" });
        const eventId =
          String(req.header("x-razorpay-event-id") || "").match(
            /^[A-Za-z0-9_-]{1,120}$/,
          )?.[0] || createHash("sha256").update(rawBody).digest("hex");
        const eventRef = adminFirestore.collection(EVENTS).doc(eventId);
        const alreadyProcessed = await eventRef.get();
        if (alreadyProcessed.exists && alreadyProcessed.data()?.processedAt)
          return res.status(200).json({ received: true });
        const payload = JSON.parse(rawBody.toString("utf8")) as any;
        await eventRef.set(
          {
            event: payload.event || "unknown",
            receivedAt: Date.now(),
            payloadHash: eventId,
          },
          { merge: true },
        );
        const payment = payload?.payload?.payment?.entity;
        if (
          payload?.event === "payment.captured" &&
          payment?.order_id &&
          payment?.id
        ) {
          const localOrder = await adminFirestore
            .collection(ORDERS)
            .doc(String(payment.order_id))
            .get();
          if (localOrder.exists)
            await fulfilOrder(
              String(payment.order_id),
              String(payment.id),
              "webhook",
            );
        }
        if (String(payload.event || "").startsWith("subscription."))
          await applySubscriptionEvent(payload);
        await eventRef.set({ processedAt: Date.now() }, { merge: true });
        return res.status(200).json({ received: true });
      } catch (error) {
        console.error("Razorpay webhook processing failed:", error);
        return res.status(500).json({ error: "WEBHOOK_PROCESSING_FAILED" });
      }
    },
  );
}

export function registerBillingRoutes(app: Express) {
  app.use("/api/billing", authenticateServerUser);

  app.get(
    "/api/billing/catalog",
    async (_req: AuthenticatedRequest, res: Response) => {
      const [plans, ids] = await Promise.all([configuredPlans(), planIds()]);
      res.json({
        currency: "INR",
        plans: plans.map((plan) => ({
          ...plan,
          checkoutAvailable: Boolean(ids[plan.id]),
        })),
        packs: creditPacks().map(({ id, label, credits, amountPaise }) => ({
          id,
          label,
          credits,
          amountPaise,
        })),
      });
    },
  );

  app.get(
    "/api/billing/context",
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const owner = await resolveBillingOwner(req);
        const workspace = ownerWorkspace(owner);
        const [entitlement, , customer] = await Promise.all([activeEntitlement(workspace), ensureFreeMonthlyGrant(workspace), owner.kind === 'individual' ? sharedAccounts().billingContact(req.user!) : Promise.resolve(null)]);
        // Credit reads must follow grant settlement; usage reads are independent.
        const [credits, publishedVideos, monthlyLearners] = await Promise.all([
          creditOwnerBalance(owner), publishedUsage(workspace), learnerUsage(workspace, entitlement.periodStart),
        ]);
        res.json({
          owner,
          product: process.env.COGVERSE_PRODUCT === 'academy' ? 'academy' : 'vlearn',
          customer,
          credits,
          plan: entitlement.plan,
          subscription: entitlement.subscription,
          usage: {
            publishedVideos,
            monthlyLearners,
          },
          renewalDate: entitlement.subscription?.currentEnd
            ? new Date(entitlement.subscription.currentEnd).toISOString()
            : null,
        });
      } catch (error: any) {
        const denied = error?.message === "BILLING_ACCESS_DENIED";
        res
          .status(
            denied
              ? 403
              : error?.message === "ORGANIZATION_NOT_FOUND"
                ? 404
                : 500,
          )
          .json({
            error: denied ? "BILLING_ACCESS_DENIED" : "BILLING_CONTEXT_FAILED",
            message: error?.message || "Unable to load billing context.",
          });
      }
    },
  );

  app.get(
    "/api/billing/orders",
    async (req: AuthenticatedRequest, res: Response) => {
      const orders = await adminFirestore
        .collection(ORDERS)
        .where("userId", "==", req.user!.uid)
        .limit(50)
        .get();
      res.json({
        orders: orders.docs
          .map((document) => document.data())
          .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)),
      });
    },
  );

  app.post(
    "/api/billing/subscriptions/checkout",
    async (req: AuthenticatedRequest, res: Response) => {
      const planId = String(req.body?.planId || "");
      const providerPlanId = (await planIds())[planId];
      if (!["creator", "academy"].includes(planId) || !providerPlanId)
        return res
          .status(400)
          .json({
            error: "PLAN_NOT_CONFIGURED",
            message:
              "This subscription plan is not available for checkout yet.",
          });
      try {
        if (
          !(await consumeSharedRateLimit(
            `subscription-checkout:${req.user!.uid}`,
            5,
            60 * 60 * 1000,
          ))
        )
          return res.status(429).json({ error: "BILLING_RATE_LIMITED" });
        await validateRazorpayPlan(
          providerPlanId,
          (await configuredBillingPlan(planId)).monthlyAmountPaise!,
        );
        const owner = await resolveBillingOwner(req);
        if (!(await mayManageBilling(req.user!, owner)))
          return res.status(403).json({ error: "BILLING_ACCESS_DENIED" });
        const current = await activeEntitlement(ownerWorkspace(owner));
        if (
          current.subscription?.status === "active" &&
          Number(current.subscription.currentEnd) > Date.now()
        )
          return res
            .status(409)
            .json({
              error: "SUBSCRIPTION_EXISTS",
              message: "Change your current plan from billing settings.",
            });
        const lockRef = adminFirestore
          .collection(SUBSCRIPTIONS)
          .doc(workspaceKey(ownerWorkspace(owner)));
        const lockId = randomUUID();
        await adminFirestore.runTransaction(async (tx) => {
          const snapshot = await tx.get(lockRef);
          const data = snapshot.data();
          if (data?.status === "active" && Number(data.currentEnd) > Date.now())
            throw new Error("SUBSCRIPTION_EXISTS");
          if (
            data?.pendingCheckoutAt &&
            Date.now() - Number(data.pendingCheckoutAt) < 15 * 60 * 1000
          )
            throw new Error("SUBSCRIPTION_CHECKOUT_PENDING");
          tx.set(
            lockRef,
            { owner, pendingCheckoutAt: Date.now(), pendingCheckoutId: lockId },
            { merge: true },
          );
        });
        let created;
        try {
          created = await razorpayApi("/subscriptions", "POST", {
            plan_id: providerPlanId,
            total_count: 120,
            quantity: 1,
            customer_notify: true,
            notes: {
              owner: workspaceKey(ownerWorkspace(owner)),
              userId: req.user!.uid,
            },
          });
          await adminFirestore
            .collection(SUBSCRIPTION_REQUESTS)
            .doc(created.id)
            .create({
              owner,
              userId: req.user!.uid,
              planId,
              providerPlanId,
              status: "created",
              createdAt: Date.now(),
            });
        } catch (error) {
          await adminFirestore.runTransaction(async (tx) => {
            const snap = await tx.get(lockRef);
            if (snap.data()?.pendingCheckoutId === lockId)
              tx.set(
                lockRef,
                { pendingCheckoutAt: null, pendingCheckoutId: null },
                { merge: true },
              );
          });
          throw error;
        }
        return res
          .status(201)
          .json({
            subscriptionId: created.id,
            keyId: created.keyId,
            planId,
            status: "created",
          });
      } catch (error: any) {
        return res
          .status(503)
          .json({
            error: "SUBSCRIPTION_CHECKOUT_FAILED",
            message: error?.message || "Unable to start subscription checkout.",
          });
      }
    },
  );

  app.post(
    "/api/billing/subscriptions/verify",
    async (req: AuthenticatedRequest, res: Response) => {
      const id = String(req.body?.razorpay_subscription_id || "");
      const paymentId = String(req.body?.razorpay_payment_id || "");
      const signature = String(req.body?.razorpay_signature || "");
      if (!id || !paymentId || !signature)
        return res.status(400).json({ error: "INVALID_SUBSCRIPTION_RESPONSE" });
      const request = await adminFirestore
        .collection(SUBSCRIPTION_REQUESTS)
        .doc(id)
        .get();
      if (!request.exists || request.data()?.userId !== req.user!.uid)
        return res.status(404).json({ error: "SUBSCRIPTION_NOT_FOUND" });
      const expected = createHmac("sha256", (await config()).keySecret)
        .update(`${paymentId}|${id}`)
        .digest("hex");
      if (!safeEqual(expected, signature))
        return res
          .status(400)
          .json({ error: "INVALID_SUBSCRIPTION_SIGNATURE" });
      await request.ref.set(
        {
          authorizationVerifiedAt: Date.now(),
          authorizationPaymentId: paymentId,
        },
        { merge: true },
      );
      return res.json({
        verified: true,
        message:
          "Authorization verified. The plan activates after Razorpay confirms the first charge.",
      });
    },
  );

  app.post(
    "/api/billing/subscriptions/change",
    async (req: AuthenticatedRequest, res: Response) => {
      const target = String(req.body?.planId || "");
      try {
        if (
          !(await consumeSharedRateLimit(
            `subscription-change:${req.user!.uid}`,
            10,
            60 * 60 * 1000,
          ))
        )
          return res.status(429).json({ error: "BILLING_RATE_LIMITED" });
        const owner = await resolveBillingOwner(req);
        if (!(await mayManageBilling(req.user!, owner)))
          return res.status(403).json({ error: "BILLING_ACCESS_DENIED" });
        const current = await activeEntitlement(ownerWorkspace(owner));
        const id = String(current.subscription?.razorpaySubscriptionId || "");
        if (!id || current.plan.id === "free")
          return res.status(409).json({ error: "NO_ACTIVE_SUBSCRIPTION" });
        if (target === "free") {
          await razorpayApi(
            `/subscriptions/${encodeURIComponent(id)}/cancel`,
            "POST",
            { cancel_at_cycle_end: true },
          );
          await adminFirestore
            .collection(SUBSCRIPTIONS)
            .doc(workspaceKey(ownerWorkspace(owner)))
            .set(
              {
                cancelAtPeriodEnd: true,
                pendingPlanId: "free",
                updatedAt: Date.now(),
              },
              { merge: true },
            );
          return res.json({
            message:
              "Cancellation scheduled for the end of the paid period. Published lessons and drafts are preserved.",
          });
        }
        const providerPlanId = (await planIds())[target];
        if (!providerPlanId || !["creator", "academy"].includes(target))
          return res.status(400).json({ error: "PLAN_NOT_CONFIGURED" });
        if (target === current.plan.id)
          return res.status(400).json({ error: "ALREADY_ON_PLAN" });
        const targetPlan = await configuredBillingPlan(target);
        const downgrade = targetPlan.monthlyAmountPaise! < current.plan.monthlyAmountPaise!;
        await validateRazorpayPlan(
          providerPlanId,
          targetPlan.monthlyAmountPaise!,
        );
        await razorpayApi(`/subscriptions/${encodeURIComponent(id)}`, "PATCH", {
          plan_id: providerPlanId,
          schedule_change_at: downgrade ? "cycle_end" : "now",
          customer_notify: true,
        });
        await adminFirestore
          .collection(SUBSCRIPTIONS)
          .doc(workspaceKey(ownerWorkspace(owner)))
          .set(
            { pendingPlanId: target, updatedAt: Date.now() },
            { merge: true },
          );
        return res.json({
          message: downgrade
            ? "Downgrade scheduled for the next billing cycle. Existing lessons remain available."
            : "Plan change requested. New limits apply when Razorpay confirms the charge.",
        });
      } catch (error: any) {
        return res
          .status(503)
          .json({
            error: "PLAN_CHANGE_FAILED",
            message: error?.message || "Unable to change plan.",
          });
      }
    },
  );

  app.post(
    "/api/billing/checkout",
    async (req: AuthenticatedRequest, res: Response) => {
      const pack = creditPacks().find(
        (item) => item.id === String(req.body?.packId || ""),
      );
      if (!pack)
        return res
          .status(400)
          .json({
            error: "INVALID_CREDIT_PACK",
            message: "This credit pack is not available.",
          });
      try {
        if (
          !(await consumeSharedRateLimit(
            `credit-checkout:${req.user!.uid}`,
            10,
            60 * 60 * 1000,
          ))
        )
          return res.status(429).json({ error: "BILLING_RATE_LIMITED" });
        const owner = await resolveBillingOwner(req);
        if (!(await mayManageBilling(req.user!, owner)))
          return res.status(403).json({ error: "BILLING_ACCESS_DENIED" });
        const entitlement = await activeEntitlement(ownerWorkspace(owner));
        if (entitlement.plan.id === "free") {
          return res
            .status(403)
            .json({
              error: "TOP_UP_REQUIRES_PAID_PLAN",
              message:
                "AI credit top-ups are available on paid plans. Choose a plan first.",
            });
        }
        const receipt = `vl_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
        const order = await razorpayOrder({
          amount: pack.amountPaise,
          receipt,
          notes: {
            userId: req.user!.uid,
            packId: pack.id,
            ownerKind: owner.kind,
            ownerId: owner.id,
          },
        });
        const now = Date.now();
        await adminFirestore
          .collection(ORDERS)
          .doc(order.id)
          .set({
            razorpayOrderId: order.id,
            receipt,
            userId: req.user!.uid,
            userEmail: req.user!.email || "",
            owner,
            packId: pack.id,
            label: pack.label,
            credits: pack.credits,
            amountPaise: pack.amountPaise,
            currency: "INR",
            status: "created",
            createdAt: now,
            updatedAt: now,
          });
        return res
          .status(201)
          .json({
            orderId: order.id,
            keyId: order.keyId,
            amountPaise: pack.amountPaise,
            currency: "INR",
            label: pack.label,
            credits: pack.credits,
            owner,
          });
      } catch (error: any) {
        return res
          .status(503)
          .json({
            error: error?.message || "CHECKOUT_UNAVAILABLE",
            message: "Unable to start checkout.",
          });
      }
    },
  );

  app.post(
    "/api/billing/verify",
    async (req: AuthenticatedRequest, res: Response) => {
      const orderId = String(req.body?.razorpay_order_id || "");
      const paymentId = String(req.body?.razorpay_payment_id || "");
      const signature = String(req.body?.razorpay_signature || "");
      if (!orderId || !paymentId || !signature)
        return res.status(400).json({ error: "INVALID_PAYMENT_RESPONSE" });
      try {
        const orderSnap = await adminFirestore
          .collection(ORDERS)
          .doc(orderId)
          .get();
        if (!orderSnap.exists || orderSnap.data()?.userId !== req.user!.uid)
          return res.status(404).json({ error: "BILLING_ORDER_NOT_FOUND" });
        const expected = createHmac("sha256", (await config()).keySecret)
          .update(`${orderId}|${paymentId}`)
          .digest("hex");
        if (!safeEqual(expected, signature))
          return res.status(400).json({ error: "INVALID_PAYMENT_SIGNATURE" });
        await orderSnap.ref.update({
          signatureVerifiedAt: Date.now(),
          paymentId,
          status: "authorized",
          updatedAt: Date.now(),
        });
        return res.json({
          verified: true,
          message:
            "Payment verified. Credits are added after Razorpay confirms capture.",
        });
      } catch (error: any) {
        return res
          .status(500)
          .json({ error: error?.message || "PAYMENT_VERIFICATION_FAILED" });
      }
    },
  );
}
