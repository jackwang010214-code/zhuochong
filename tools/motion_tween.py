"""Motion-aware pose transitions that keep one clean silhouette per frame."""

import math

import cv2
import numpy as np
from PIL import Image


def _gray(array):
    rgb = array[:, :, :3].astype(np.float32)
    alpha = array[:, :, 3:4].astype(np.float32) / 255
    flat = (rgb * alpha + 235 * (1 - alpha)).astype(np.uint8)
    return cv2.cvtColor(flat, cv2.COLOR_RGB2GRAY)


def _warp(array, flow, amount, xx, yy):
    pixels = array.astype(np.float32)
    alpha = pixels[:, :, 3:4] / 255
    premultiplied = np.concatenate((pixels[:, :, :3] * alpha, pixels[:, :, 3:4]), axis=2)
    amount = np.float32(amount)
    warped = cv2.remap(premultiplied, xx - amount * flow[:, :, 0],
                       yy - amount * flow[:, :, 1], cv2.INTER_LINEAR,
                       borderMode=cv2.BORDER_CONSTANT)
    result_alpha = warped[:, :, 3:4]
    rgb = np.where(result_alpha > 1, warped[:, :, :3] * 255 / np.maximum(result_alpha, 1), 0)
    return Image.fromarray(np.clip(np.concatenate((rgb, result_alpha), axis=2), 0, 255).astype(np.uint8), 'RGBA')


def sequence(stops, between=3, hold=1):
    """Tween each pair with optical flow and a clean pose switch at midpoint."""
    result = []
    for start, end in zip(stops, stops[1:]):
        result.extend([start] * hold)
        if start.tobytes() == end.tobytes():
            continue
        a, b = np.asarray(start.convert('RGBA')), np.asarray(end.convert('RGBA'))
        flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        forward = flow.calc(_gray(a), _gray(b), None)
        backward = flow.calc(_gray(b), _gray(a), None)
        yy, xx = np.mgrid[:a.shape[0], :a.shape[1]].astype(np.float32)
        for index in range(1, between + 1):
            t = (1 - math.cos(math.pi * index / (between + 1))) / 2
            if t < .5:
                frame = _warp(a, forward, t, xx, yy)
            else:
                frame = _warp(b, backward, 1 - t, xx, yy)
            result.append(frame)
    result.extend([stops[-1]] * hold)
    return result
