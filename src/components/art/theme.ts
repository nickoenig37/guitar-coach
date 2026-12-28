// Colours and small helpers shared by the lesson pictures. Every picture is drawn on a 320 × 200 board.
import { FINGER_COLORS } from '../ChordDiagram';

export const INK = '#160b33', CREAM = '#fff8ec', YELLOW = '#ffd23f', PINK = '#ff4f9a', CYAN = '#3ee6ff', GOOD = '#5cff8a', BAD = '#ff4f5e', ORANGE = '#ff9f1c';
export const BACK = '#5e43b8', BACK_LIGHT = '#7458cf', SKIN = '#f2a873', SKIN_DARK = '#d98350', NAIL = '#ffd9bd';
export const WOOD = '#ffb347', WOOD_DARK = '#d9822b', NECK = '#8a4b2a', NECK_DARK = '#6b361d', METAL = '#e4e6f5', STRING = '#fff3d6';
export const FINGER = { index: FINGER_COLORS[1], middle: FINGER_COLORS[2], ring: FINGER_COLORS[3], pinky: FINGER_COLORS[4], thumb: PINK };

/** Line widths of the six strings, thickest (low E) first. */
export const GAUGE = [5, 4.2, 3.5, 2.8, 2.2, 1.7];
