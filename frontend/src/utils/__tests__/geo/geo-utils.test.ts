import { Feature, Polygon } from "geojson";
import { describe, expect, it } from "vitest";

import { MAX_TRAINING_AREA_SIZE, MIN_TRAINING_AREA_SIZE } from "@/config";
import {
  calculateGeoJSONArea,
  snapGeoJSONPolygonToClosestTile,
  validateGeoJSONArea,
} from "@/utils";

const makeRectFeature = (
  west: number,
  south: number,
  east: number,
  north: number,
): Feature<Polygon> => ({
  type: "Feature",
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
      ],
    ],
  },
  properties: {},
});

describe("validateGeoJSONArea", () => {
  it("returns true (invalid) for zero-area collapsed polygons", () => {
    const collapsedLine = makeRectFeature(0, 0, 0, 0.002);
    expect(calculateGeoJSONArea(collapsedLine)).toBe(0);
    expect(validateGeoJSONArea(collapsedLine)).toBe(true);
  });

  it("returns true (invalid) when a narrow polygon collapses to a line after tile snapping", () => {
    // ~22 m wide by ~333 m tall (~7,400 m2 > MIN_TRAINING_AREA_SIZE),
    // but both west/east edges snap to the same zoom-19 tile corner.
    const narrowPolygon = makeRectFeature(0.00005, 0.0001, 0.00025, 0.0031);
    expect(calculateGeoJSONArea(narrowPolygon)).toBeGreaterThan(
      MIN_TRAINING_AREA_SIZE,
    );
    expect(validateGeoJSONArea(narrowPolygon)).toBe(false);

    snapGeoJSONPolygonToClosestTile(narrowPolygon.geometry);
    expect(calculateGeoJSONArea(narrowPolygon)).toBe(0);
    expect(validateGeoJSONArea(narrowPolygon)).toBe(true);
  });

  it("returns true (invalid) for polygons below minimum or above maximum area", () => {
    const tooSmall = makeRectFeature(0, 0, 0.0003, 0.0003);
    const tooLarge = makeRectFeature(0, 0, 0.05, 0.05);
    expect(calculateGeoJSONArea(tooSmall)).toBeLessThan(MIN_TRAINING_AREA_SIZE);
    expect(calculateGeoJSONArea(tooLarge)).toBeGreaterThan(
      MAX_TRAINING_AREA_SIZE,
    );
    expect(validateGeoJSONArea(tooSmall)).toBe(true);
    expect(validateGeoJSONArea(tooLarge)).toBe(true);
  });

  it("returns false (valid) for polygons within acceptable bounds", () => {
    const valid = makeRectFeature(0, 0, 0.002, 0.002);
    const area = calculateGeoJSONArea(valid);
    expect(area).toBeGreaterThanOrEqual(MIN_TRAINING_AREA_SIZE);
    expect(area).toBeLessThanOrEqual(MAX_TRAINING_AREA_SIZE);
    expect(validateGeoJSONArea(valid)).toBe(false);
  });
});
