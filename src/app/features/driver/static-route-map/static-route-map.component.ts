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

import { routeBounds, type RouteCoordinate } from "../route-geometry";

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
  templateUrl: './static-route-map.component.html',
  styleUrl: "./static-route-map.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaticRouteMapComponent implements AfterViewInit, OnChanges, OnDestroy {
  private readonly factory = inject(STATIC_ROUTE_MAP_FACTORY);
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('mapContainer');
  private map?: MapLibreMap;
  private resizeObserver?: ResizeObserver;
  private destroyed = false;
  protected readonly followingId = signal<string | null>(null);
  private lastFollowedFix: string | null = null;
  private frame = 0;
  private rendered = new Map<string, MapVehicle>();
  private loaded = false;

  readonly paths = input.required<readonly (readonly RouteCoordinate[])[]>();
  readonly routeColor = input.required<string>();
  readonly mapLabel = input.required<string>();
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
    if (changes['mapLabel'] && !changes['mapLabel'].firstChange) this.stopFollowing();
    if (changes['paths'] || changes['routeColor']) this.renderRoute();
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
    if (!this.loaded) return;
    const own=this.vehicles().find(v=>v.own);
    if (this.paths().some(path=>path.length>=2) && own) {
      this.centerOnOwn(own,400);
      return;
    }
    // A temporary loss of the tracker must not pan a following camera away.
    if (this.followingId() && !own) return;
    this.stopFollowing();
    this.fitRoute();
  }

  private stopFollowing(): void { this.followingId.set(null); this.lastFollowedFix=null; }

  private centerOnOwn(own: MapVehicle, duration: number): void {
    this.lastFollowedFix=own.fixTime;
    this.map?.easeTo({center:[own.longitude,own.latitude],bearing:own.heading,zoom:16,duration});
  }

  protected follow(): void {
    if (this.followingId()) { this.stopFollowing(); return; }
    const own=this.vehicles().find(v=>v.own);
    if (!own || !this.map) return;
    this.followingId.set(own.id);
    this.centerOnOwn(own,400);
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
      map.on?.('dragstart', () => this.stopFollowing());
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
    const paths = this.paths().filter(path => path.length >= 2);
    const features: GeoJSON.Feature<GeoJSON.LineString | GeoJSON.Point>[] = [];
    for (const path of paths) {
      const coordinates = path.map(([longitude, latitude]): [number, number] => [longitude, latitude]);
      features.push(
        { type: 'Feature', properties: { endpoint: null }, geometry: { type: 'LineString', coordinates } },
        { type: 'Feature', properties: { endpoint: 'origin' }, geometry: { type: 'Point', coordinates: [...coordinates[0]] } },
        { type: 'Feature', properties: { endpoint: 'destination' }, geometry: { type: 'Point', coordinates: [...coordinates.at(-1)!] } },
      );
    }
    const data: GeoJSON.FeatureCollection<GeoJSON.LineString | GeoJSON.Point> = { type: 'FeatureCollection', features };
    const existing = this.map.getSource('official-route') as GeoJSONSource | undefined;
    if (existing) {
      existing.setData(data);
      this.map.setPaintProperty('official-route-line', 'line-color', this.routeColor());
    } else if (features.length) {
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
    if (!this.followingId()) this.fitRoute();
  }

  private renderVehicles(): void {
    const map = this.map;
    if (!map) return;
    const incoming = this.vehicles();
    cancelAnimationFrame(this.frame);
    const previous = this.rendered;
    if (!previous.size && incoming.length && !this.paths().some(path => path.length >= 2)) this.fitRoute();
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
    const following=this.followingId();
    if (following && own && following!==own.id) this.stopFollowing();
    else if (following && own && own.fixTime!==this.lastFollowedFix) this.centerOnOwn(own,500);
    // Drop stale coordinates immediately, but retain the user's Follow intent.
    // The next authorized fresh fix for the same jeepney resumes the camera.
    if (!own) this.lastFollowedFix=null;
  }

  private fitRoute(): void {
    const coordinates = this.paths().flat();
    if (coordinates.length >= 2) this.map?.fitBounds(routeBounds(coordinates), { animate: false, maxZoom: 16, padding: 40 });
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
