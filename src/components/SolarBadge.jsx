export default function SolarBadge({ className = '' }) {
  return (
    <div className={`relative rounded-full bg-amber-400 flex items-center justify-center shrink-0 ${className}`}>
      <svg viewBox="0 0 24 24" className="w-3/5 h-3/5 text-amber-700" fill="currentColor" aria-hidden="true">
        <circle cx="12" cy="12" r="4.2" />
        {Array.from({ length: 12 }).map((_, i) => (
          <rect
            key={i}
            x="11.2" y="0.6" width="1.6" height="3" rx="0.8"
            transform={`rotate(${i * 30} 12 12)`}
          />
        ))}
      </svg>
    </div>
  );
}