package com.btl.portal.domain.passport;

import java.awt.Color;
import java.awt.Shape;
import java.util.List;

/**
 * ONE STAMP READY TO BE PRESSED: its frame and its letters around the origin, before it is turned and moved.
 *
 * @param lines   the strokes of the frame, already as wide as they are
 * @param filled  the letters, and in a banner the band behind its heading
 * @param cut     what is left of the paper inside {@code filled}: the heading of a banner
 * @param colour  of the ink
 */
record StampedInk(List<Shape> lines, List<Shape> filled, List<Shape> cut, Color colour) {
}
