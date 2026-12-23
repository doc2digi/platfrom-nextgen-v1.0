import type { HandlerContext, HandlerEvent, HandlerResponse } from '@netlify/aws-lambda-compat';
import { withLambda } from '@netlify/aws-lambda-compat';
import serverless from 'serverless-http';
import type { Express } from 'express';

export function netlifyApi(createApp: () => Express) {
  let apiHandler: ReturnType<typeof serverless> | undefined;

  async function handleApi(
    event: HandlerEvent,
    context: HandlerContext,
  ): Promise<HandlerResponse> {
    // Netlify invokes this function instead of starting an HTTP listener.
    apiHandler ??= serverless(createApp());
    return (await apiHandler(event, context)) as HandlerResponse;
  }

  return withLambda(handleApi);
}
