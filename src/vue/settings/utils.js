export function formatDay(timestamp) {
  const date = new Date(timestamp);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

export function formatRelative(timestamp) {
  const now = Date.now();
  const diff = now - timestamp;
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
  const date = new Date(timestamp);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const today = new Date(now);
  if (date.toDateString() === today.toDateString()) return '今天 ' + time;
  const yesterday = new Date(now - 86400000);
  if (date.toDateString() === yesterday.toDateString()) return '昨天 ' + time;
  return `${date.getMonth() + 1}月${date.getDate()}日 ${time}`;
}
