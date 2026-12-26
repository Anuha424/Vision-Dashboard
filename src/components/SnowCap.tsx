interface SnowCapProps {
  visible: boolean;
  level: number;
  onScoop: () => void;
}

export function SnowCap({ visible, level, onScoop }: SnowCapProps) {
  if (!visible || level <= 0.08) {
    return null;
  }

  const clamped = Math.max(0.15, Math.min(1, level));

  return (
    <button
      type="button"
      onClick={onScoop}
      title="Собрать снег с карточки для снеговика"
      aria-label="Собрать снег с карточки для снеговика"
      className="snow-cap"
      style={{
        opacity: 0.55 + clamped * 0.45,
        transform: `scaleY(${0.45 + clamped * 0.72})`,
      }}
    >
      <svg
        viewBox="0 0 400 18"
        preserveAspectRatio="none"
        className="snow-cap-svg"
        aria-hidden="true"
      >
        <path
          d="M0,14 C16,2 38,3 58,9 C78,1 112,0 142,8 C170,1 206,1 234,9 C264,0 302,2 328,8 C354,2 382,3 400,14 L400,18 L0,18 Z"
          fill="#eef4fb"
          stroke="rgba(110, 134, 162, 0.45)"
          strokeWidth="1.2"
        />
        <path
          d="M12,13 C26,6 46,6 60,11 C82,4 114,4 140,10 C172,4 204,5 232,11 C266,4 300,5 326,10 C352,5 376,6 390,13"
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}
