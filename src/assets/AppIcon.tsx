export default function AppIcon({
  size = 24,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1024 1024"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="fc-bg" x1="12%" y1="6%" x2="88%" y2="94%">
          <stop offset="0%" stopColor="#9CE0FF" />
          <stop offset="48%" stopColor="#5BB9FD" />
          <stop offset="100%" stopColor="#358EEB" />
        </linearGradient>
        <radialGradient id="fc-glow" cx="24%" cy="18%" r="64%">
          <stop offset="0%" stopColor="#E6F7FF" stopOpacity="0.65" />
          <stop offset="55%" stopColor="#B8E7FF" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#358EEB" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="fc-card" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#F1F8FF" />
        </linearGradient>
        <linearGradient id="fc-band" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#B8E4FF" />
          <stop offset="100%" stopColor="#7EC8FC" />
        </linearGradient>
        <linearGradient id="fc-ring" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#EBF5FF" />
          <stop offset="100%" stopColor="#C9E4FA" />
        </linearGradient>
        <linearGradient id="fc-wing-1" x1="10%" y1="90%" x2="92%" y2="12%">
          <stop offset="0%" stopColor="#46A6F7" />
          <stop offset="55%" stopColor="#7ED3FF" />
          <stop offset="100%" stopColor="#D6F4FF" />
        </linearGradient>
        <linearGradient id="fc-wing-2" x1="12%" y1="88%" x2="90%" y2="18%">
          <stop offset="0%" stopColor="#5BB8FB" />
          <stop offset="60%" stopColor="#A6E3FF" />
          <stop offset="100%" stopColor="#EFFAFF" />
        </linearGradient>
        <linearGradient id="fc-today" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#5CC0FF" />
          <stop offset="100%" stopColor="#2F8CEB" />
        </linearGradient>
      </defs>
      <rect x="64" y="64" width="896" height="896" rx="212" fill="url(#fc-bg)" />
      <rect x="64" y="64" width="896" height="896" rx="212" fill="url(#fc-glow)" />
      <rect
        x="68"
        y="68"
        width="888"
        height="888"
        rx="208"
        fill="none"
        stroke="rgba(255,255,255,0.48)"
        strokeWidth="8"
      />
      <rect x="208" y="256" width="584" height="546" rx="112" fill="url(#fc-card)" />
      <path
        d="M208 368C208 306.144 258.144 256 320 256H680C741.856 256 792 306.144 792 368V398H208V368Z"
        fill="url(#fc-band)"
      />
      <circle cx="364" cy="296" r="44" fill="#3A96EC" opacity="0.22" />
      <circle cx="636" cy="296" r="44" fill="#3A96EC" opacity="0.22" />
      <rect x="330" y="182" width="68" height="148" rx="34" fill="url(#fc-ring)" />
      <rect x="602" y="182" width="68" height="148" rx="34" fill="url(#fc-ring)" />
      <rect x="292" y="458" width="96" height="84" rx="26" fill="url(#fc-today)" />
      <rect x="424" y="458" width="96" height="84" rx="26" fill="#D4ECFF" />
      <rect x="556" y="458" width="96" height="84" rx="26" fill="#D4ECFF" />
      <rect x="292" y="578" width="96" height="84" rx="26" fill="#D4ECFF" />
      <rect x="424" y="578" width="96" height="84" rx="26" fill="#D4ECFF" />
      <path
        d="M366 802C498 766 566 648 666 562C740 498 830 472 894 420C904 510 854 612 768 688C684 762 560 806 366 802Z"
        fill="url(#fc-wing-1)"
      />
      <path
        d="M412 802C536 782 618 708 712 642C776 598 832 586 868 564C844 656 774 734 676 776C596 810 500 812 412 802Z"
        fill="url(#fc-wing-2)"
        opacity="0.92"
      />
    </svg>
  );
}
