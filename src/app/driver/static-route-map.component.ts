import {
  ChangeDetectionStrategy,
  Component,
  InjectionToken,
  inject,
  input,
  type AfterViewInit,
  type ElementRef,
  type OnChanges,
  type SimpleChanges,
  type OnDestroy,
  signal,
  computed,
  viewChild,
} from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import type { GeoJSONSource, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import { addIcons } from 'ionicons';
import { locateOutline } from 'ionicons/icons';

import { routeBounds, type RouteCoordinate } from './route-geometry';

export type StaticRouteMapFactory = (container: HTMLElement) => Promise<MapLibreMap>;

const routeOnlyStyle: StyleSpecification = {
  version: 8, sources: {}, layers: [{id:'background',type:'background',paint:{'background-color':'#eef2f4'}}],
};
export interface MapVehicle { id: string; plate: string; color: string; own: boolean; longitude: number; latitude: number; heading: number; fixTime: string }

export const STATIC_ROUTE_MAP_FACTORY = new InjectionToken<StaticRouteMapFactory>('STATIC_ROUTE_MAP_FACTORY', {
  providedIn: 'root',
  factory: () => async (container) => {
    const maplibre = await import('maplibre-gl');
    maplibre.setWorkerUrl(new URL('maplibre/maplibre-gl-worker.mjs', document.baseURI).href);
    const map = new maplibre.Map({
      container,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [123.8854, 10.3157],
      zoom: 11,
      attributionControl: false,
      interactive: true,
    });
    map.addControl(new maplibre.AttributionControl({ compact: true }), 'bottom-right');
    return map;
  },
});

@Component({
  selector: 'app-static-route-map',
  standalone: true,
  imports: [IonButton, IonIcon],
  template: `
    <div class="map-frame">
      <div #mapContainer class="map" role="img" [attr.aria-label]="'Official route map from ' + originName() + ' to ' + destinationName()"></div>
      <ion-button class="recenter" size="small" fill="solid" aria-label="Recenter route map" (click)="recenter()">
        <ion-icon name="locate-outline" slot="start" aria-hidden="true" /> Recenter
      </ion-button>
      @if (hasOwn()) { <ion-button class="follow" size="small" fill="solid" (click)="follow()">Follow jeepney</ion-button> }
      @if (failed() || basemapUnavailable()) { <ion-button class="retry" size="small" (click)="retry()">Retry map</ion-button> }
    </div>
    @if (basemapUnavailable() && !failed()) {
      <p class="map-error" role="status">Road background unavailable. Showing official route geometry and fresh tracker positions only.</p>
    }
    @if (failed()) {
      <p class="map-error" role="status">The route map could not be displayed. The official route details remain available above.</p>
    }
  `,
  styles: `
    .map-frame { background: #eef2f4; border: 1px solid var(--vr-color-border); border-radius: var(--vr-radius-md); min-height: 15rem; overflow: hidden; position: relative; }
    .map { height: clamp(15rem, 48dvh, 29rem); overflow: hidden; position: relative; width: 100%; }
    :host ::ng-deep .maplibregl-canvas-container { height: 100%; }
    :host ::ng-deep .maplibregl-canvas { left: 0; position: absolute; top: 0; }
    .recenter { position: absolute; right: var(--vr-space-2); top: var(--vr-space-2); z-index: 2; }
    .follow { position: absolute; left: 0.5rem; top: 0.5rem; z-index: 2; }
    .retry { position: absolute; left: 0.5rem; bottom: 0.5rem; z-index: 2; }
    .recenter, .follow, .retry { min-height: 44px; }
    @media (max-width: 360px) { .follow { left: auto; right: var(--vr-space-2); top: calc(var(--vr-space-2) + 48px); } }
    .map-error { color: var(--vr-color-danger-text); font-size: 0.875rem; margin: var(--vr-space-2) 0 0; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaticRouteMapComponent implements AfterViewInit, OnChanges, OnDestroy {
  private readonly factory = inject(STATIC_ROUTE_MAP_FACTORY);
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('mapContainer');
  private map?: MapLibreMap;
  private resizeObserver?: ResizeObserver;
  private destroyed = false;
  private following = false;
  private frame = 0;
  private rendered = new Map<string, MapVehicle>();
  private loaded = false;

  readonly coordinates = input.required<readonly RouteCoordinate[]>();
  readonly routeColor = input.required<string>();
  readonly originName = input.required<string>();
  readonly destinationName = input.required<string>();
  readonly vehicles = input<readonly MapVehicle[]>([]);
  protected readonly hasOwn = computed(() => this.vehicles().some(v => v.own));
  protected readonly failed = signal(false);
  protected readonly basemapUnavailable = signal(false);
  private loadTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    addIcons({ locateOutline });
  }

  ngAfterViewInit(): void {
    void this.initialize();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.loaded || !this.map) return;
    if (changes['coordinates'] || changes['routeColor']) this.renderRoute();
    if (changes['vehicles']) this.renderVehicles();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    clearTimeout(this.loadTimer);
    this.resizeObserver?.disconnect();
    cancelAnimationFrame(this.frame);
    this.map?.remove();
  }

  protected recenter(): void {
    this.following = false;
    if (this.loaded) this.fitRoute();
  }

  protected follow(): void {
    this.following = true;
    const own = this.vehicles().find(v => v.own);
    if (own && this.map) this.map.easeTo({center: [own.longitude, own.latitude], bearing: own.heading, zoom: 16, duration: 400});
  }

  protected retry(): void {
    clearTimeout(this.loadTimer); cancelAnimationFrame(this.frame);
    this.resizeObserver?.disconnect(); this.map?.remove(); this.map = undefined; this.loaded = false; this.rendered.clear();
    this.basemapUnavailable.set(false); this.failed.set(false); void this.initialize();
  }

  private async initialize(): Promise<void> {
    try {
      const map = await this.factory(this.container().nativeElement);
      if (this.destroyed) {
        map.remove();
        return;
      }
      this.map = map;
      const draw = () => {
        if (this.destroyed || this.map !== map || this.loaded) return;
        clearTimeout(this.loadTimer);
        try { this.loaded = true; this.failed.set(false); this.renderRoute(); this.renderVehicles(); }
        catch { this.failed.set(true); }
      };
      const fallback = () => {
        if (this.destroyed || this.map !== map || this.loaded || this.basemapUnavailable()) return;
        clearTimeout(this.loadTimer);
        this.basemapUnavailable.set(true);
        try {
          map.once('style.load', draw);
          map.setStyle(routeOnlyStyle, {diff:false});
          this.loadTimer = setTimeout(() => { if (!this.loaded && this.map === map) this.failed.set(true); }, 4000);
        } catch { this.failed.set(true); }
      };
      map.once('load', draw);
      map.on?.('dragstart', () => { this.following = false; });
      map.on?.('error', fallback);
      if (!this.loaded) this.loadTimer = setTimeout(fallback, 6000);
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => map.resize());
        this.resizeObserver.observe(this.container().nativeElement);
      }
    } catch {
      this.failed.set(true);
    }
  }

  private renderRoute(): void {
    if (!this.map) return;
    const coordinates = this.coordinates();
    if (coordinates.length < 2) return;
    const mutableCoordinates: [number, number][] = coordinates.map(([longitude, latitude]) => [longitude, latitude]);
    const data: GeoJSON.FeatureCollection<GeoJSON.LineString | GeoJSON.Point> = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { endpoint: null }, geometry: { type: 'LineString', coordinates: mutableCoordinates } },
        { type: 'Feature', properties: { endpoint: 'origin' }, geometry: { type: 'Point', coordinates: [...coordinates[0]] } },
        { type: 'Feature', properties: { endpoint: 'destination' }, geometry: { type: 'Point', coordinates: [...coordinates.at(-1)!] } },
      ],
    };
    const existing = this.map.getSource('official-route') as GeoJSONSource | undefined;
    if (existing) {
      existing.setData(data);
      this.map.setPaintProperty('official-route-line', 'line-color', this.routeColor());
    } else {
      this.map.addSource('official-route', { type: 'geojson', data });
      this.map.addLayer({
        id: 'official-route-line',
        type: 'line',
        source: 'official-route',
        filter: ['==', '$type', 'LineString'],
        paint: { 'line-color': this.routeColor(), 'line-width': 6, 'line-opacity': 0.9 },
      });
      this.map.addLayer({
        id: 'official-route-endpoints',
        type: 'circle',
        source: 'official-route',
        filter: ['==', '$type', 'Point'],
        paint: { 'circle-color': '#ffffff', 'circle-radius': 7, 'circle-stroke-color': this.routeColor(), 'circle-stroke-width': 4 },
      });
    }
    this.fitRoute();
  }

  private renderVehicles(): void {
    const map = this.map;
    if (!map) return;
    const incoming = this.vehicles();
    cancelAnimationFrame(this.frame);
    const previous = this.rendered;
    if (!previous.size && incoming.length && this.coordinates().length < 2) this.fitRoute();
    const reducedMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const started = performance.now();
    const update = (fraction: number) => {
      const rendered = incoming.map(v => {
        const old = previous.get(v.id);
        const distance = old ? Math.hypot(v.longitude - old.longitude, v.latitude - old.latitude) * 111_000 : Infinity;
        const delta = old ? Date.parse(v.fixTime) - Date.parse(old.fixTime) : Infinity;
        if (!old || reducedMotion || delta <= 0 || delta > 30_000 || distance > 500) return v;
        return { ...v, longitude: old.longitude + (v.longitude-old.longitude)*fraction, latitude: old.latitude+(v.latitude-old.latitude)*fraction };
      });
      const data: GeoJSON.FeatureCollection<GeoJSON.Point> = { type:'FeatureCollection', features: rendered.map(v => ({
        type:'Feature', geometry:{type:'Point', coordinates:[v.longitude,v.latitude]},
        properties:{ color: v.color, plate:v.plate, own:v.own, heading:v.heading }
      })) };
      const source = map.getSource('driver-vehicles') as GeoJSONSource | undefined;
      if (source) source.setData(data);
      else if (incoming.length) {
        map.addSource('driver-vehicles', { type:'geojson', data });
        map.addLayer({ id:'driver-vehicle-points', type:'circle', source:'driver-vehicles', paint:{
          'circle-color':['get','color'], 'circle-radius':['case',['get','own'],10,7], 'circle-stroke-color':['case',['get','own'],'#111827','#ffffff'], 'circle-stroke-width':3
        } });
        if (!this.basemapUnavailable()) map.addLayer({ id:'driver-vehicle-labels', type:'symbol', source:'driver-vehicles', layout:{
          'text-field':['get','plate'], 'text-size':12, 'text-offset':[0,1.5], 'text-font':['Noto Sans Regular']
        }, paint:{'text-color':'#111827','text-halo-color':'#ffffff','text-halo-width':2} });
      }
      this.rendered = new Map(rendered.map(v => [v.id,v]));
    };
    const loop = () => {
      const fraction = Math.min(1,(performance.now()-started)/800);
      update(fraction);
      if (fraction < 1 && !reducedMotion) this.frame = requestAnimationFrame(loop);
    };
    if (incoming.some(v => previous.get(v.id)?.fixTime !== v.fixTime) && previous.size && !reducedMotion) loop(); else update(1);
    const own = incoming.find(v => v.own);
    if (this.following && own) map.easeTo({center:[own.longitude,own.latitude],bearing:own.heading,zoom:16,duration:500});
    if (!own) this.following = false;
  }

  private fitRoute(): void {
    if (this.coordinates().length >= 2) this.map?.fitBounds(routeBounds(this.coordinates()), { animate: false, maxZoom: 16, padding: 40 });
    else if (this.vehicles().length > 1) {
      const points = this.vehicles().map(v => [v.longitude, v.latitude] as const);
      // Reserve overlay space so the nearest/farthest marker is not hidden under a control.
      const narrow = typeof window !== 'undefined' && window.innerWidth <= 360;
      this.map?.fitBounds(routeBounds(points), { animate: false, maxZoom: 15,
        padding: { top: narrow ? 120 : 64, bottom: 64, left: 40, right: 40 } });
    } else if (this.vehicles().length === 1) {
      this.map?.easeTo({ center: [this.vehicles()[0].longitude, this.vehicles()[0].latitude], zoom: 13, duration: 0 });
    }
  }
}
