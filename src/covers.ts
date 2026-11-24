export const gradients = [
  'linear-gradient(115deg, #7c6cff 0%, #5b8cff 45%, #22d3ee 100%)',
  'linear-gradient(135deg, #f97316, #ec4899 60%, #8b5cf6)',
  'linear-gradient(135deg, #0f172a, #1e3a8a 50%, #0891b2)',
  'linear-gradient(135deg, #a3e635, #22d3ee)',
  'linear-gradient(135deg, #fde68a, #f472b6 55%, #a78bfa)',
  'linear-gradient(160deg, #111827, #4c1d95 60%, #db2777)',
  'linear-gradient(135deg, #34d399, #3b82f6 60%, #6366f1)',
  'linear-gradient(135deg, #fb7185, #f59e0b)',
]

export function coverStyle(cover: string): Record<string, string> {
  if (!cover) return {}
  const match = /^gradient:(\d+)$/.exec(cover)
  if (match) return { backgroundImage: gradients[Number(match[1]) % gradients.length]! }
  return { backgroundImage: `url("${cover.replace(/"/g, '')}")` }
}

export const emojis = [
  '📄', '📝', '📌', '📚', '📖', '🗂️', '📁', '🗃️', '📊', '📈', '🧭', '🗺️', '✅', '☑️', '🎯', '🚀',
  '💡', '🧠', '✨', '⭐', '🔥', '⚡', '🌱', '🌿', '🌊', '☀️', '🌙', '🍀', '🎨', '🎵', '🎬', '📷',
  '💻', '🛠️', '⚙️', '🧪', '🔬', '🧩', '🔒', '🔑', '🏠', '🏢', '✈️', '🧳', '🍳', '☕', '🍎', '🏃',
  '💪', '🧘', '❤️', '💬', '📅', '⏰', '💰', '🛒', '🎁', '🎓', '👋', '🤝', '🐾', '🌍', '🏔️', '🌸',
]
