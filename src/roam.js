// 桌宠在桌面移动的纯几何逻辑，不依赖 Electron，方便单测。

import {clamp} from './util.js';

export const MARGIN = 6;

export function clampToArea(x, y, area, size, margin = MARGIN) {
  const minX = area.x + margin;
  const minY = area.y + margin;
  const maxX = Math.max(minX, area.x + area.width - size.width - margin);
  const maxY = Math.max(minY, area.y + area.height - size.height - margin);
  return {x: Math.round(clamp(x, minX, maxX)), y: Math.round(clamp(y, minY, maxY))};
}

export function planWalk({x, area, size, minDistance = 90, maxDistance = 440, random = Math.random}) {
  const minX = area.x + MARGIN;
  const maxX = area.x + area.width - size.width - MARGIN;
  if (maxX - minX < 60) return null;
  const leftRoom = x - minX;
  const rightRoom = maxX - x;
  const directions = [];
  if (leftRoom >= minDistance) directions.push(-1);
  if (rightRoom >= minDistance) directions.push(1);
  if (!directions.length) return null;
  const direction = directions[Math.floor(random() * directions.length)];
  const room = direction === 1 ? rightRoom : leftRoom;
  const usable = Math.min(room, maxDistance);
  const distance = Math.min(usable, minDistance + Math.round(random() * Math.max(0, usable - minDistance)));
  return {
    targetX: Math.round(clamp(x + direction * distance, minX, maxX)),
    direction: direction === 1 ? 'right' : 'left'
  };
}

export function positionVisible(x, y, area, size, margin = MARGIN) {
  return x + size.width > area.x + margin
    && x < area.x + area.width - margin
    && y + size.height > area.y + margin
    && y < area.y + area.height - margin;
}
