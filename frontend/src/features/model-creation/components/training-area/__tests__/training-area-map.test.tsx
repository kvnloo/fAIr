import { act, render } from "@testing-library/react";
import { Feature, Polygon } from "geojson";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DrawingModes } from "@/enums";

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

  const renderMapWithSnapshot = (snapshot: Feature<Polygon>[]) => {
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
        map={map as any}
        drawingMode={DrawingModes.RECTANGLE}
        setDrawingMode={vi.fn()}
        terraDraw={terraDraw as any}
        mapContainerRef={null}
        trainingAreaIsPending={false}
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
});
