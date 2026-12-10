// Mesmo símbolo "F" e lettering do Nexus Food Scalle, com o nome do produto: Food Master.
export function LogoF({ className = "h-7 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 140" aria-hidden="true" className={`text-primary-ink ${className}`}>
      <path
        fillRule="evenodd"
        fill="currentColor"
        d="M156 63 153 57 146 51 138 47 130 45 76 45 66 46 54 51 46 56 38 61 28 70 20 82 14 91 14 93 16 93 22 89 28 86 39 82 53 80 67 80 73 78 77 76 79 74 86 65 89 61 93 59 96 58 136 58 136 58 138 62 138 64 136 65 118 65 110 66 101 68 99 69 99 71 102 72 136 72 138 75 138 76 136 79 136 79 104 80 100 81 99 82 99 83 100 84 103 85 107 86 134 86 137 87 138 89 138 90 137 92 135 93 41 93 35 94 26 96 21 99 15 103 11 107 7 112 4 116 2 122 0 130 0 138 2 139 38 139 44 139 51 137 56 135 62 130 69 123 73 115 75 113 78 112 126 112 131 112 138 109 146 105 151 100 155 95 157 90 159 82 160 75 158 68ZM160 0 159 0 78 0 70 2 60 5 54 8 48 13 41 19 38 23 33 31 30 38 20 64 20 65 29 56 38 48 51 41 62 37 78 34 120 34 126 34 135 31 143 26 148 22 152 17 157 9Z"
      />
    </svg>
  );
}

export function Logo({ compact = false, label = "Food Master" }: { compact?: boolean; label?: string }) {
  return (
    <div className="flex items-center gap-2.5" aria-label={label}>
      <LogoF className="h-7 w-8 shrink-0" />
      {!compact && (
        <span className="font-display text-base font-black uppercase leading-none tracking-[0.04em]">{label}</span>
      )}
    </div>
  );
}
