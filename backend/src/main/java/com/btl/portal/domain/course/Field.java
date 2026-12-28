package com.btl.portal.domain.course;

/** A number for every place of a grid. */
final class Field {

	final int width;

	final int height;

	private final float[] values;

	Field(int width, int height) {
		this.width = width;
		this.height = height;
		this.values = new float[width * height];
	}

	float get(int x, int y) {
		return values[y * width + x];
	}

	void set(int x, int y, float value) {
		values[y * width + x] = value;
	}

	/** Between the four places round it; outside the grid, the nearest one of its edge. */
	float between(double x, double y) {
		double inX = Math.clamp(x, 0, width - 1.0);
		double inY = Math.clamp(y, 0, height - 1.0);
		int left = Math.min((int) inX, width - 2);
		int top = Math.min((int) inY, height - 2);
		double right = inX - left;
		double down = inY - top;

		return (float) ((get(left, top) * (1 - right) + get(left + 1, top) * right) * (1 - down)
				+ (get(left, top + 1) * (1 - right) + get(left + 1, top + 1) * right) * down);
	}

	/** Each place as the mean of those round it, weighed by the bell curve this wide; the edge goes on past itself. */
	Field softened(double by) {
		int reach = (int) (3 * by);
		double[] weights = new double[2 * reach + 1];
		double all = 0;

		for (int at = -reach; at <= reach; at++) {
			weights[at + reach] = Math.exp(-.5 * at * at / by / by);
			all += weights[at + reach];
		}

		for (int at = 0; at < weights.length; at++) {
			weights[at] /= all;
		}

		return along(weights, 1, 0).along(weights, 0, 1);
	}

	private Field along(double[] weights, int stepX, int stepY) {
		Field soft = new Field(width, height);
		int reach = weights.length / 2;

		for (int y = 0; y < height; y++) {
			for (int x = 0; x < width; x++) {
				double sum = 0;

				for (int at = -reach; at <= reach; at++) {
					sum += weights[at + reach]
							* get(Math.clamp(x + (long) at * stepX, 0, width - 1), Math.clamp(y + (long) at * stepY, 0, height - 1));
				}

				soft.set(x, y, (float) sum);
			}
		}

		return soft;
	}

	/** Every second place both ways. */
	Field halved() {
		Field half = new Field((width + 1) / 2, (height + 1) / 2);

		for (int y = 0; y < half.height; y++) {
			for (int x = 0; x < half.width; x++) {
				half.set(x, y, get(2 * x, 2 * y));
			}
		}

		return half;
	}
}
