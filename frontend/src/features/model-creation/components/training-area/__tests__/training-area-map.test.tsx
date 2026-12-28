import { act, render } from "@testing-library/react";
import { Feature, Polygon } from "geojson";
import type { LngLatBoundsLike, Map as MapLibreMap } from "maplibre-gl";
import type { TerraDraw } from "terra-draw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DrawingModes } from "@/enums";
import { featureIsWithinBounds, validateGeoJSONArea } from "@/utils";

const { mutateAsyncMock, showWarningToastMock, showSuccessToastMock } =
  vi.hoisted(() => ({
    mutateAsyncMock: vi.fn(),
    showWarningToastMock: vi.fn(),
    showSuccessToastMock: vi.fn(),
  }));

vi.mock("@/features/model-creation/hooks/use-training-areas", () => ({
  useCreateTrainingArea: () => ({ mutateAsync: mutateAsyncMock }),
  useGetTrainingDatasetLabels: () => ({ data: undefined, isPending: false }),
}));

vi.mock("@/components/map", () => ({
  DrawControl: () => null,
  MapComponent: ({ children }: { children?: React.ReactNode }) => (
    <div>{children}</div>
  ),
  MapCursorToolTip: () => null,
}));

vi.mock("@/features/model-creation/components/map-layers", () => ({
  TrainingAreasLayers: () => null,
  TrainingAreasLabelsLayers: () => null,
  MaskBoundsLayers: () => null,
}));

vi.mock("@/utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/utils")>();
  return {
    ...actual,
    showWarningToast: showWarningToastMock,
    showSuccessToast: showSuccessToastMock,
  };
});

import TrainingAreaMap from "../training-area-map";

const makeFeature = (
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

describe("TrainingAreaMap post-snap AOI validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderMapWithSnapshot = (
    snapshot: Feature<Polygon>[],
    tileServiceBounds?: LngLatBoundsLike,
  ) => {
    const handlers: Record<string, () => Promise<void> | void> = {};
    const terraDraw = {
      on: vi.fn((event: string, cb: () => Promise<void> | void) => {
        handlers[event] = cb;
      }),
      off: vi.fn(),
      getSnapshot: vi.fn(() => snapshot),
      clear: vi.fn(),
    };
    const map = {
      on: vi.fn(),
      off: vi.fn(),
      getBounds: vi.fn(() => ({
        getWest: () => 0,
        getSouth: () => 0,
        getEast: () => 1,
        getNorth: () => 1,
      })),
    };

    render(
      <TrainingAreaMap
        tileServiceURL="https://example.org/{z}/{x}/{y}.png"
        trainingDatasetId={42}
        offset={0}
        map={map as unknown as MapLibreMap}
        drawingMode={DrawingModes.RECTANGLE}
        setDrawingMode={vi.fn()}
        terraDraw={terraDraw as unknown as TerraDraw}
        mapContainerRef={null}
        trainingAreaIsPending={false}
        tileServiceBounds={tileServiceBounds}
        trainingDatasetOffset={{ x: 0, y: 0 }}
      />,
    );

    return { handlers, terraDraw };
  };

  it("rejects a narrow polygon that collapses to a line after snapping and does not submit it", async () => {
    const narrowFeature = makeFeature(0.00005, 0.0001, 0.00025, 0.0031);
    const { handlers, terraDraw } = renderMapWithSnapshot([narrowFeature]);

    await act(async () => {
      await handlers.finish();
    });

    expect(showWarningToastMock).toHaveBeenCalledTimes(1);
    expect(terraDraw.clear).toHaveBeenCalledTimes(1);
    expect(mutateAsyncMock).not.toHaveBeenCalled();
  });

  it("submits a valid polygon that remains above minimum area after snapping", async () => {
    const validFeature = makeFeature(0.0001, 0.0001, 0.002, 0.002);
    const { handlers, terraDraw } = renderMapWithSnapshot([validFeature]);

    await act(async () => {
      await handlers.finish();
    });

    expect(showWarningToastMock).not.toHaveBeenCalled();
    expect(mutateAsyncMock).toHaveBeenCalledTimes(1);
    expect(terraDraw.clear).toHaveBeenCalledTimes(1);
  });

  it("rejects a polygon within OAM bounds pre-snap that snaps outside OAM bounds", async () => {
    const bounds: LngLatBoundsLike = [0, 0, 0.00195, 0.003];
    const nearEdgeFeature = makeFeature(0.0001, 0.0001, 0.0019, 0.002);

    expect(validateGeoJSONArea(nearEdgeFeature)).toBe(false);
    expect(featureIsWithinBounds(bounds, nearEdgeFeature)).toBe(true);

    const { handlers, terraDraw } = renderMapWithSnapshot(
      [nearEdgeFeature],
      bounds,
    );

    await act(async () => {
      await handlers.finish();
    });

    expect(featureIsWithinBounds(bounds, nearEdgeFeature)).toBe(false);
    expect(showWarningToastMock).toHaveBeenCalledWith(
      "The drawn polygon extends beyond the OAM bounds. Please ensure the training area is within the specified bounds.",
    );
    expect(terraDraw.clear).toHaveBeenCalledTimes(1);
    expect(mutateAsyncMock).not.toHaveBeenCalled();
  });
});
