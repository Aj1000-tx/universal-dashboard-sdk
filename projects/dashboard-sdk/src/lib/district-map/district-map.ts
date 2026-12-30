import {
  AfterViewInit,
  Component,
  ElementRef,
  OnChanges,
  OnDestroy,
  PLATFORM_ID,
  SimpleChanges,
  ViewChild,
  ViewEncapsulation,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import * as L from 'leaflet';

export type DistrictMapGeoJson = FeatureCollection<
  Polygon | MultiPolygon,
  Record<string, unknown>
>;

export interface DistrictMapSummaryItem {
  id: string;
  name: string;
  value: number | null;
}

export const DISTRICT_MAP_BLUE_COLORS = [
  '#dbeafe',
  '#93c5fd',
  '#60a5fa',
  '#2563eb',
  '#1e3a8a',
];
export const DISTRICT_MAP_GREEN_COLORS = [
  '#dcfce7',
  '#86efac',
  '#4ade80',
  '#16a34a',
  '#14532d',
];
const DEFAULT_NO_DATA_COLOR = '#cbd5e1';

@Component({
  selector: 'uds-district-map',
  standalone: true,
  templateUrl: './district-map.html',
  styleUrl: './district-map.css',
  encapsulation: ViewEncapsulation.None,
})
export class DistrictMap implements AfterViewInit, OnChanges, OnDestroy {
  readonly title = input.required<string>();
  readonly geoJson = input.required<DistrictMapGeoJson>();
  readonly values = input<Record<string, number | null>>({});
  readonly districtIdProperty = input<string>('id');
  readonly districtNameProperty = input<string>('name');
  readonly selectedDistrictId = input<string | null>(null);
  readonly colors = input<string[]>(DISTRICT_MAP_BLUE_COLORS);
  readonly noDataColor = input<string>(DEFAULT_NO_DATA_COLOR);
  readonly districtSelected = output<string>();
  readonly districts = signal<DistrictMapSummaryItem[]>([]);
  readonly errorMessage = signal<string | null>(null);
  readonly colorRamp = signal('');

  @ViewChild('mapContainer', { static: true })
  private mapContainer!: ElementRef<HTMLDivElement>;

  private readonly platformId = inject(PLATFORM_ID);
  private map?: L.Map;
  private geoJsonLayer?: L.GeoJSON;
  private resizeObserver?: ResizeObserver;
  private lastObservedSize?: { width: number; height: number };
  private viewReady = false;

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.refreshMap(true, true);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.viewReady) {
      return;
    }

    const rebuildLayer =
      changes['geoJson'] !== undefined ||
      changes['districtIdProperty'] !== undefined ||
      changes['districtNameProperty'] !== undefined;
    this.refreshMap(rebuildLayer, changes['geoJson'] !== undefined);
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.lastObservedSize = undefined;
    this.removeGeoJsonLayer();
    this.map?.off();
    this.map?.remove();
    this.map = undefined;
  }

  private refreshMap(rebuildLayer: boolean, fitBounds = false): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const validationError = this.validateInputs();
    this.errorMessage.set(validationError);

    if (validationError) {
      this.districts.set([]);
      this.removeGeoJsonLayer();
      return;
    }

    const summary = this.buildSummary();
    this.districts.set(summary);
    this.colorRamp.set(`linear-gradient(to right, ${this.colors().join(', ')})`);

    if (summary.length === 0) {
      this.removeGeoJsonLayer();
      return;
    }

    if (!this.map) {
      this.createMap();
    }

    if (rebuildLayer || !this.geoJsonLayer) {
      this.createGeoJsonLayer(fitBounds || !this.geoJsonLayer);
    } else {
      this.updateFeatureStyles();
    }
  }

  private createMap(): void {
    const container = this.mapContainer.nativeElement;
    this.map = L.map(container, {
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
      touchZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      dragging: false,
    });

    const initialSize = container.getBoundingClientRect();
    this.lastObservedSize = {
      width: initialSize.width,
      height: initialSize.height,
    };

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        const size = entries[entries.length - 1]?.contentRect;
        if (!size || size.width <= 0 || size.height <= 0) {
          return;
        }

        const previousSize = this.lastObservedSize;
        if (
          previousSize &&
          previousSize.width === size.width &&
          previousSize.height === size.height
        ) {
          return;
        }

        this.lastObservedSize = { width: size.width, height: size.height };
        this.map?.invalidateSize({ pan: false, animate: false });
      });
      this.resizeObserver.observe(container);
    }
  }

  private createGeoJsonLayer(fitBounds: boolean): void {
    const map = this.map;

    if (!map) {
      return;
    }

    this.removeGeoJsonLayer();
    this.geoJsonLayer = L.geoJSON(this.geoJson(), {
      style: (feature) => this.getFeatureStyle(feature?.properties ?? {}),
      onEachFeature: (feature, layer) => {
        const district = this.getDistrictSummary(feature.properties ?? {});
        if (!district) {
          throw new Error('Validated district feature could not be resolved.');
        }

        layer.bindTooltip(this.createTooltip(district), {
          permanent: false,
          sticky: true,
          direction: 'auto',
          className: 'uds-district-map__tooltip',
          opacity: 1,
        });
        layer.on('mouseover', () => {
          layer.setTooltipContent(this.createTooltip(district));
          layer.openTooltip();
          if (district.id !== this.selectedDistrictId()) {
            const path = layer as L.Path;
            path.setStyle({
              color: '#ea580c',
              weight: 2.5,
              fillOpacity: 0.98,
            });
            path.getElement?.()?.classList.add('uds-district-map__feature--hover');
          }
        });
        layer.on('mouseout', () => {
          layer.closeTooltip();
          const path = layer as L.Path;
          path.getElement?.()?.classList.remove('uds-district-map__feature--hover');
          path.setStyle(this.getFeatureStyle(feature.properties ?? {}));
        });
        layer.on('click', () => this.districtSelected.emit(district.id));
      },
    }).addTo(map);

    const bounds = this.geoJsonLayer.getBounds();
    if (fitBounds && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [16, 16] });
    }
  }

  private updateFeatureStyles(): void {
    this.geoJsonLayer?.setStyle((feature) =>
      this.getFeatureStyle(feature?.properties ?? {}),
    );
  }

  private removeGeoJsonLayer(): void {
    const layer = this.geoJsonLayer;

    if (layer) {
      layer.eachLayer((featureLayer) => {
        featureLayer.off();
        featureLayer.unbindTooltip();
      });
      layer.off();
      layer.remove();
      this.geoJsonLayer = undefined;
    }
  }

  private getFeatureStyle(properties: Record<string, unknown>): L.PathOptions {
    const district = this.getDistrictSummary(properties);
    const selected = district?.id === this.selectedDistrictId();

    return {
      color: selected ? '#D81B60' : '#ffffff',
      weight: selected ? 2.5 : 1,
      fillColor: district ? this.getValueColor(district.value) : this.noDataColor(),
      fillOpacity: selected ? 0.84 : 0.72,
    };
  }

  private getValueColor(value: number | null): string {
    if (value === null) {
      return this.noDataColor();
    }

    const colors = this.colors();
    const availableValues = this.districts()
      .map((district) => district.value)
      .filter((item): item is number => item !== null);
    const min = Math.min(...availableValues);
    const max = Math.max(...availableValues);
    const ratio = min === max ? 0.5 : (value - min) / (max - min);
    const index = Math.round(ratio * (colors.length - 1));

    return colors[index] ?? colors[0] ?? this.noDataColor();
  }

  private getDistrictSummary(properties: Record<string, unknown>): DistrictMapSummaryItem | undefined {
    const id = this.getId(properties[this.districtIdProperty()]);
    return this.districts().find((district) => district.id === id);
  }

  private getId(value: unknown): string | undefined {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }

    return undefined;
  }

  private buildSummary(): DistrictMapSummaryItem[] {
    const valueById = this.values();

    return this.geoJson().features.map((feature) => {
      const properties = feature.properties;
      const id = this.getId(properties[this.districtIdProperty()]);
      const name = properties[this.districtNameProperty()];

      if (!id || typeof name !== 'string') {
        throw new Error('Validated district feature is missing its ID or name.');
      }

      return {
        id,
        name: name.trim(),
        value: valueById[id] ?? null,
      };
    });
  }

  private createTooltip(district: DistrictMapSummaryItem): HTMLElement {
    const container = document.createElement('div');
    container.className = 'uds-district-map__tooltip-content';
    const name = document.createElement('strong');
    name.className = 'uds-district-map__tooltip-name';
    name.textContent = district.name;
    container.append(name);

    const value = document.createElement('div');
    value.className = 'uds-district-map__tooltip-value';
    value.textContent =
      district.value === null ? 'No data available' : `Value: ${district.value}`;
    container.append(value);
    return container;
  }

  private validateInputs(): string | null {
    const collection: unknown = this.geoJson();

    if (!this.isRecord(collection) || collection['type'] !== 'FeatureCollection') {
      return 'District map data must be a GeoJSON FeatureCollection.';
    }

    const features = collection['features'];
    if (!Array.isArray(features)) {
      return 'District map GeoJSON must contain a features array.';
    }

    const idProperty = this.districtIdProperty().trim();
    const nameProperty = this.districtNameProperty().trim();
    if (!idProperty || !nameProperty) {
      return 'District ID and name property names must be non-empty.';
    }

    const ids = new Set<string>();
    for (const feature of features) {
      if (!this.isRecord(feature) || feature['type'] !== 'Feature') {
        return 'Each district map entry must be a GeoJSON Feature.';
      }

      const properties = feature['properties'];
      if (!this.isRecord(properties)) {
        return 'Each district feature must contain a properties object.';
      }

      const id = this.getId(properties[idProperty]);
      if (!id) {
        return `Each district feature must have a valid "${idProperty}" property.`;
      }
      if (ids.has(id)) {
        return `District map contains duplicate ID "${id}".`;
      }
      ids.add(id);

      const name = properties[nameProperty];
      if (typeof name !== 'string' || name.trim().length === 0) {
        return `Each district feature must have a valid "${nameProperty}" property.`;
      }

      if (!this.isValidGeometry(feature['geometry'])) {
        return 'District features must contain valid Polygon or MultiPolygon geometry.';
      }
    }

    const values: unknown = this.values();
    if (!this.isRecord(values)) {
      return 'District values must be an object keyed by district ID.';
    }

    for (const [id, value] of Object.entries(values)) {
      if (!ids.has(id)) {
        return `District values contain unknown ID "${id}".`;
      }
      if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) {
        return `District value for ID "${id}" must be a finite number or null.`;
      }
    }

    const colors = this.colors();
    if (colors.length === 0 || colors.some((color) => color.trim().length === 0)) {
      return 'District map colors must contain at least one non-empty color.';
    }
    if (this.noDataColor().trim().length === 0) {
      return 'District map no-data color must be non-empty.';
    }

    // These values feed both a gradient and SVG fill attributes. Accept only
    // literal colors, never secondary image layers or deferred URL references.
    if ([...colors, this.noDataColor()].some(color =>
      !/^[a-z0-9#.,%+() /-]+$/i.test(color) ||
      /(?:url|var|attr|env|image|image-set) *\(/i.test(color) ||
      (typeof CSS !== 'undefined' && CSS.supports && !CSS.supports('color', color))
    )) {
      return 'District map colors must be literal CSS colors.';
    }

    const selectedId = this.selectedDistrictId();
    if (selectedId !== null && !ids.has(selectedId)) {
      return `Selected district ID "${selectedId}" does not exist in the GeoJSON.`;
    }

    return null;
  }

  private isValidGeometry(value: unknown): boolean {
    if (!this.isRecord(value)) {
      return false;
    }

    const coordinates = value['coordinates'];
    if (value['type'] === 'Polygon') {
      return this.isPolygonCoordinates(coordinates);
    }
    if (value['type'] === 'MultiPolygon') {
      return Array.isArray(coordinates) &&
        coordinates.length > 0 &&
        coordinates.every((polygon) => this.isPolygonCoordinates(polygon));
    }

    return false;
  }

  private isPolygonCoordinates(value: unknown): boolean {
    return (
      Array.isArray(value) &&
      value.length > 0 &&
      value.every(
        (ring) =>
          Array.isArray(ring) &&
          ring.length >= 4 &&
          ring.every((position) => this.isPosition(position)) &&
          this.positionsMatch(ring[0], ring[ring.length - 1]),
      )
    );
  }

  private isPosition(value: unknown): value is number[] {
    return (
      Array.isArray(value) &&
      value.length >= 2 &&
      value.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate))
    );
  }

  private positionsMatch(first: unknown, last: unknown): boolean {
    return (
      this.isPosition(first) &&
      this.isPosition(last) &&
      first[0] === last[0] &&
      first[1] === last[1]
    );
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
