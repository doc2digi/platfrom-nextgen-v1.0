type StickyCTAProps = {
  primaryLabel: string;
  secondaryLabel?: string;
};

export function StickyCTA({ primaryLabel, secondaryLabel }: StickyCTAProps) {
  return (
    <div className="panel stack">
      <button className="primary-btn" type="button">
        {primaryLabel}
      </button>
      {secondaryLabel ? (
        <button className="secondary-btn" type="button">
          {secondaryLabel}
        </button>
      ) : null}
    </div>
  );
}
