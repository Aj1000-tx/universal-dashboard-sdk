import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { FeatureCollection, Polygon } from 'geojson';
import { vi } from 'vitest';
import { DistrictMap } from './district-map';

interface MockFeatureLayer {
  handlers: Record<string, () => void>;
  tooltips: HTMLElement[];
  tooltipOptions: Array<Record<string, unknown> | undefined>;
  element: SVGElement;
  tooltipOpen: boolean;
  on(event: string, handler: () => void): void;
  off(): void;
  bindTooltip(content: HTMLElement, options?: Record<string, unknown>): void;
  unbindTooltip(): void;
  setTooltipContent(content: HTMLElement): void;
  openTooltip(): void;
  closeTooltip(): void;
  setStyle(style: object): void;
  getElement(): SVGElement;
}

interface MockGeoJsonLayer {
  features: MockFeatureLayer[];
  style: ((feature: { properties: Record<string, unknown> }) => object) | null;
  addTo(map: MockMap): MockGeoJsonLayer;
  eachLayer(callback: (layer: MockFeatureLayer) => void): void;
  setStyle(style: (feature: { properties: Record<string, unknown> }) => object): void;
  getBounds(): { isValid(): boolean };
  resetStyle(layer: MockFeatureLayer): void;
  off(): void;
  remove(): void;
}

interface MockMap {
  fitBounds: ReturnType<typeof vi.fn>;
  invalidateSize: ReturnType<typeof vi.fn>;
  off: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
}

const leafletMocks = vi.hoisted(() => ({
  maps: [] as MockMap[],
  mapOptions: [] as Array<Record<string, unknown>>,
  layers: [] as MockGeoJsonLayer[],
  options: [] as Array<{
    style: (feature: { properties: Record<string, unknown> }) => object;
    onEachFeature: (feature: { properties: Record<string, unknown> }, layer: MockFeatureLayer) => void;
  }>,
}));

vi.mock('leaflet', () => ({
  map: vi.fn((_container: HTMLElement, options: Record<string, unknown>) => {
    leafletMocks.mapOptions.push(options);
    const map: MockMap = {
      fitBounds: vi.fn(),
      invalidateSize: vi.fn(),
      off: vi.fn(),
      remove: vi.fn(),
    };
    leafletMocks.maps.push(map);
    return map;
  }),
  geoJSON: vi.fn(
    (
      collection: { features: Array<{ properties: Record<string, unknown> }> },
      options: (typeof leafletMocks.options)[number],
    ) => {
      const features: MockFeatureLayer[] = collection.features.map((feature) => {
        const layer: MockFeatureLayer = {
          handlers: {},
          tooltips: [],
          tooltipOptions: [],
          element: document.createElementNS('http://www.w3.org/2000/svg', 'path'),
          tooltipOpen: false,
          on(event, handler) {
            this.handlers[event] = handler;
          },
          off: vi.fn(),
          bindTooltip: vi.fn(function (
            this: MockFeatureLayer,
            content: HTMLElement,
            tooltipOptions?: Record<string, unknown>,
          ) {
            this.tooltips.push(content);
            this.tooltipOptions.push(tooltipOptions);
          }),
          unbindTooltip: vi.fn(),
          setTooltipContent: vi.fn(function (
            this: MockFeatureLayer,
            content: HTMLElement,
          ) {
            this.tooltips[0] = content;
          }),
          openTooltip: vi.fn(function (this: MockFeatureLayer) {
            this.tooltipOpen = true;
          }),
          closeTooltip: vi.fn(function (this: MockFeatureLayer) {
            this.tooltipOpen = false;
          }),
          setStyle: vi.fn(),
          getElement() {
            return this.element;
          },
        };
        options.onEachFeature(feature, layer);
        return layer;
      });

      const geoJsonLayer: MockGeoJsonLayer = {
        features,
        style: options.style,
        addTo: vi.fn(() => geoJsonLayer),
        eachLayer(callback) {
          features.forEach(callback);
        },
        setStyle: vi.fn(function (this: MockGeoJsonLayer, style) {
          this.style = style;
        }),
        getBounds: () => ({ isValid: () => true }),
        resetStyle: vi.fn(),
        off: vi.fn(),
        remove: vi.fn(),
      };
      leafletMocks.options.push(options);
      leafletMocks.layers.push(geoJsonLayer);
      return geoJsonLayer;
    },
  ),
}));

const square = (west: number, south: number): Polygon => ({
  type: 'Polygon',
  coordinates: [
    [
      [west, south],
      [west + 1, south],
      [west + 1, south + 1],
      [west, south + 1],
      [west, south],
    ],
  ],
});

const geoJson: FeatureCollection<Polygon, Record<string, unknown>> = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { code: 'D1', name: 'North' },
      geometry: square(1, 1),
    },
    {
      type: 'Feature',
      properties: { code: 'D2', name: 'South' },
      geometry: square(3, 3),
    },
  ],
};

describe('DistrictMap', () => {
  let fixture: ComponentFixture<DistrictMap>;

  beforeEach(async () => {
    leafletMocks.maps.length = 0;
    leafletMocks.mapOptions.length = 0;
    leafletMocks.layers.length = 0;
    leafletMocks.options.length = 0;

    await TestBed.configureTestingModule({
      imports: [DistrictMap],
    }).compileComponents();

    fixture = TestBed.createComponent(DistrictMap);
    fixture.componentRef.setInput('title', 'District Overview');
    fixture.componentRef.setInput('geoJson', geoJson);
    fixture.componentRef.setInput('values', { D1: 12, D2: null });
    fixture.componentRef.setInput('districtIdProperty', 'code');
    fixture.componentRef.setInput('districtNameProperty', 'name');
  });

  it('creates a map, fits the GeoJSON bounds, and renders an accessible value summary', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const map = leafletMocks.maps[0];

    expect(element.querySelector('h2')?.textContent).toContain('District Overview');
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    expect(map.invalidateSize).not.toHaveBeenCalled();
    expect(element.querySelector('[aria-label="District map values"]')?.textContent).toContain(
      'North: 12',
    );
    expect(element.textContent).toContain('South: No data available');
    expect(element.querySelector('.uds-district-map__legend')?.textContent).toContain('Lower');
    expect(element.querySelector('.uds-district-map__legend')?.textContent).toContain('Higher');
    expect(element.querySelector('.uds-district-map__legend')?.textContent).toContain('No data');
    expect(
      element.querySelector('.uds-district-map__legend-gradient')?.getAttribute('style'),
    ).toContain('linear-gradient(to right');
    expect(
      leafletMocks.layers[0].features.every(
        (feature) =>
          feature.tooltipOptions[0]?.['permanent'] === false &&
          feature.tooltipOptions[0]?.['sticky'] === true,
      ),
    ).toBe(true);
  });

  it('disables map zooming and panning interactions', () => {
    fixture.detectChanges();

    expect(leafletMocks.mapOptions[0]).toEqual(
      expect.objectContaining({
        zoomControl: false,
        scrollWheelZoom: false,
        touchZoom: false,
        doubleClickZoom: false,
        boxZoom: false,
        keyboard: false,
        dragging: false,
      }),
    );
    expect(leafletMocks.maps[0].fitBounds).toHaveBeenCalledTimes(1);
  });

  it('emits the stable district ID and binds a safe tooltip with its value', () => {
    fixture.detectChanges();

    const emittedIds: string[] = [];
    fixture.componentInstance.districtSelected.subscribe((id) => emittedIds.push(id));
    const layer = leafletMocks.layers[0].features[0];

    expect(layer.tooltipOpen).toBe(false);
    layer.handlers['mouseover']?.();
    expect(layer.tooltipOpen).toBe(true);
    layer.handlers['click']?.();

    const tooltip = layer.tooltips[0];
    expect(emittedIds).toEqual(['D1']);
    expect(tooltip.className).toContain('uds-district-map__tooltip-content');
    expect(tooltip.querySelector('.uds-district-map__tooltip-name')?.textContent).toBe('North');
    expect(tooltip.textContent).toContain('Value: 12');
    expect(layer.tooltipOptions[0]).toEqual(
      expect.objectContaining({
        className: 'uds-district-map__tooltip',
        opacity: 1,
        permanent: false,
        sticky: true,
      }),
    );
    layer.handlers['mouseout']?.();
    expect(layer.tooltipOpen).toBe(false);
  });

  it('applies a distinct hover style and restores the normal style on mouseout', () => {
    fixture.detectChanges();

    const layer = leafletMocks.layers[0].features[0];
    layer.handlers['mouseover']?.();

    expect(layer.setStyle).toHaveBeenLastCalledWith({
      color: '#ea580c',
      weight: 2.5,
      fillOpacity: 0.98,
    });
    expect(layer.element.classList.contains('uds-district-map__feature--hover')).toBe(true);
    expect(layer.tooltips[0].textContent).toContain('Value: 12');
    expect(layer.tooltipOpen).toBe(true);

    layer.handlers['mouseout']?.();

    expect(layer.element.classList.contains('uds-district-map__feature--hover')).toBe(false);
    expect(layer.closeTooltip).toHaveBeenCalledOnce();
    expect(layer.tooltipOpen).toBe(false);
    expect(layer.setStyle).toHaveBeenLastCalledWith(
      expect.objectContaining({
        color: '#ffffff',
        weight: 1,
        fillOpacity: 0.72,
      }),
    );
  });

  it('keeps selected styling distinct from hover and restores it on mouseout', () => {
    fixture.componentRef.setInput('selectedDistrictId', 'D1');
    fixture.detectChanges();

    const layer = leafletMocks.layers[0].features[0];
    const selectedStyle = leafletMocks.layers[0].style?.({ properties: { code: 'D1' } });

    expect(selectedStyle).toEqual(
      expect.objectContaining({
        color: '#D81B60',
        weight: 2.5,
        fillOpacity: 0.84,
      }),
    );

    layer.handlers['mouseover']?.();
    expect(layer.setStyle).not.toHaveBeenCalledWith(
      expect.objectContaining({ color: '#ea580c', fillOpacity: 0.98 }),
    );
    expect(layer.tooltips[0].textContent).toContain('Value: 12');

    layer.handlers['mouseout']?.();
    expect(layer.setStyle).toHaveBeenLastCalledWith(selectedStyle);
    expect(layer.tooltipOpen).toBe(false);
  });

  it('highlights a selected district and clears the highlight when selection is null', () => {
    fixture.componentRef.setInput('selectedDistrictId', 'D2');
    fixture.detectChanges();

    const layer = leafletMocks.layers[0];
    expect(layer.style?.({ properties: { code: 'D2' } })).toEqual(
      expect.objectContaining({
        color: '#D81B60',
        weight: 2.5,
        fillOpacity: 0.84,
      }),
    );
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelectorAll('li')[1]
        .getAttribute('aria-current'),
    ).toBe('true');

    fixture.componentRef.setInput('selectedDistrictId', null);
    fixture.detectChanges();

    expect(layer.style?.({ properties: { code: 'D2' } })).toEqual(
      expect.objectContaining({
        color: '#ffffff',
        weight: 1,
        fillOpacity: 0.72,
      }),
    );
  });

  it('rejects URL layers before constructing a gradient or SVG fill', () => {
    fixture.componentRef.setInput('colors', ['red), url(https://invalid.example), linear-gradient(blue']);
    fixture.detectChanges();
    expect(fixture.componentInstance.errorMessage()).toContain('literal CSS colors');
    expect(fixture.componentInstance.colorRamp()).not.toContain('url(');
  });

  it('renders the configured palette and no-data color in the legend and map styles', () => {
    const greenColors = ['#dcfce7', '#86efac', '#4ade80', '#16a34a', '#14532d'];
    fixture.componentRef.setInput('colors', greenColors);
    fixture.componentRef.setInput('noDataColor', '#d1d5db');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const gradient = element.querySelector<HTMLElement>(
      '.uds-district-map__legend-gradient',
    );
    const noDataSwatch = element.querySelector<HTMLElement>(
      '.uds-district-map__legend-swatch',
    );
    const style = leafletMocks.layers[0].style?.({
      properties: { code: 'D2', name: 'South' },
    });

    expect(fixture.componentInstance.colorRamp()).toBe(
      `linear-gradient(to right, ${greenColors.join(', ')})`,
    );
    expect(gradient?.style.background).toContain('rgb(220, 252, 231)');
    expect(noDataSwatch?.style.backgroundColor).toBe('rgb(209, 213, 219)');
    expect(style).toEqual(expect.objectContaining({ fillColor: '#d1d5db' }));
  });

  it('uses the configured no-data color and updates values without recreating the map', () => {
    fixture.componentRef.setInput('noDataColor', '#aabbcc');
    fixture.detectChanges();

    const map = leafletMocks.maps[0];
    const geoJsonLayer = leafletMocks.layers[0];
    const style = geoJsonLayer.style?.({ properties: { code: 'D2', name: 'South' } });

    expect(style).toEqual(expect.objectContaining({ fillColor: '#aabbcc' }));
    expect(leafletMocks.maps).toHaveLength(1);

    fixture.componentRef.setInput('values', { D1: 30, D2: 10 });
    fixture.detectChanges();

    expect(leafletMocks.maps).toHaveLength(1);
    expect(geoJsonLayer.setStyle).toHaveBeenCalled();
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    expect(map.invalidateSize).not.toHaveBeenCalled();
  });

  it('does not refit map bounds during selection updates', () => {
    fixture.detectChanges();

    const map = leafletMocks.maps[0];
    expect(map.fitBounds).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('selectedDistrictId', 'D2');
    fixture.detectChanges();
    fixture.componentRef.setInput('selectedDistrictId', null);
    fixture.detectChanges();

    expect(map.fitBounds).toHaveBeenCalledTimes(1);
  });

  it('refits bounds when the GeoJSON input changes', () => {
    fixture.detectChanges();

    const map = leafletMocks.maps[0];
    fixture.componentRef.setInput('geoJson', {
      ...geoJson,
      features: [...geoJson.features],
    });
    fixture.detectChanges();

    expect(map.fitBounds).toHaveBeenCalledTimes(2);
  });

  it('shows an empty state for an empty FeatureCollection', () => {
    fixture.componentRef.setInput('geoJson', { type: 'FeatureCollection', features: [] });
    fixture.componentRef.setInput('values', {});
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[role="status"]')?.textContent,
    ).toContain('No district data available yet.');
    expect(leafletMocks.maps).toHaveLength(0);
  });

  it('reports missing IDs and malformed GeoJSON instead of rendering invalid features', () => {
    fixture.componentRef.setInput('geoJson', {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: 'No ID' },
          geometry: square(1, 1),
        },
      ],
    });
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent,
    ).toContain('valid "code" property');
    expect(leafletMocks.maps).toHaveLength(0);

    fixture.componentRef.setInput('geoJson', {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { code: 'bad', name: 'Bad geometry' },
          geometry: { type: 'Polygon', coordinates: [] },
        },
      ],
    });
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent,
    ).toContain('valid Polygon or MultiPolygon geometry');
  });

  it('rejects unknown value IDs and non-finite district values', () => {
    fixture.componentRef.setInput('values', { UNKNOWN: 1 });
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent,
    ).toContain('unknown ID "UNKNOWN"');

    fixture.componentRef.setInput('values', { D1: Number.NaN });
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent,
    ).toContain('must be a finite number or null');
  });

  it('disconnects observers and destroys Leaflet layers and map on component teardown', () => {
    const disconnect = vi.fn();
    const observe = vi.fn();
    let resizeObserver: MockResizeObserver | undefined;
    class MockResizeObserver {
      private readonly callback: ResizeObserverCallback;

      constructor(callback: ResizeObserverCallback) {
        this.callback = callback;
        resizeObserver = this;
      }

      observe = observe;
      disconnect = disconnect;

      trigger(width: number, height: number): void {
        const entry = {
          contentRect: { width, height },
        } as ResizeObserverEntry;
        this.callback([entry], this as unknown as ResizeObserver);
      }
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    fixture.detectChanges();

    const map = leafletMocks.maps[0];
    const layer = leafletMocks.layers[0];
    resizeObserver?.trigger(0, 200);
    resizeObserver?.trigger(100, 200);
    expect(map.invalidateSize).toHaveBeenCalledTimes(1);
    expect(map.invalidateSize).toHaveBeenLastCalledWith({ pan: false, animate: false });
    resizeObserver?.trigger(100, 200);
    resizeObserver?.trigger(100, 0);
    expect(map.invalidateSize).toHaveBeenCalledTimes(1);
    resizeObserver?.trigger(140, 200);
    expect(map.invalidateSize).toHaveBeenCalledTimes(2);
    expect(map.invalidateSize).toHaveBeenLastCalledWith({ pan: false, animate: false });

    fixture.destroy();

    expect(observe).toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalled();
    expect(layer.features[0].off).toHaveBeenCalled();
    expect(layer.features[0].unbindTooltip).toHaveBeenCalled();
    expect(layer.remove).toHaveBeenCalled();
    expect(map.off).toHaveBeenCalled();
    expect(map.remove).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
