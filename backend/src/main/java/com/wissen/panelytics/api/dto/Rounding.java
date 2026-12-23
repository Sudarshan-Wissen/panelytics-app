package com.wissen.panelytics.api.dto;

/** Percentages, percentage points and plain ratios go over the wire rounded to one decimal place. */
final class Rounding {

    private Rounding() {
    }

    static Double round1(Double n) {
        return n == null ? null : Math.round(n * 10) / 10.0;
    }

    static double round1(double n) {
        return Math.round(n * 10) / 10.0;
    }
}
