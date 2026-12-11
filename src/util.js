// 跨模块共用的小工具，避免各文件重复实现。

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const finite = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
