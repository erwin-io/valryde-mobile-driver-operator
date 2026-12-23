import {
  ChangeDetectionStrategy, Component, ViewEncapsulation, input, output, inject, InjectionToken,
  type AfterViewInit, type OnChanges, type OnDestroy, type ElementRef, signal, viewChild,
} from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { addIcons } from 'ionicons';
import { locateOutline } from 'ionicons/icons';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import type { FeatureCollection, Point } from 'geojson';
import type { Vehicle } from '../core/scoped-mobile-tracking';
import type { GroupJeepney } from './operator-tracking.service';

export type GroupLiveVehicle = Vehicle & Pick<GroupJeepney, 'plateNo' | 'colorHex'>;
export type OperatorMapFactory = (container: HTMLElement) => Promise<MapLibreMap>;
export const OPERATOR_MAP_FACTORY = new InjectionToken<OperatorMapFactory>('OPERATOR_MAP_FACTORY', {
  providedIn: 'root',
  factory: () => async container => {
    const maplibre = await import('maplibre-gl');
    maplibre.setWorkerUrl(new URL('maplibre/maplibre-gl-worker.mjs', document.baseURI).href);
    return new maplibre.Map({ container, style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [123.8854,10.3157], zoom:11, attributionControl: false, maxPitch:0, dragRotate:false });
  }
});

export function groupGeoJson(vehicles: readonly GroupLiveVehicle[]): FeatureCollection<Point> {
  return { type: 'FeatureCollection', features: vehicles.map(v => ({
    type:'Feature', id:v.jeepneyId, properties: {
      jeepneyId:v.jeepneyId, color:v.colorHex, offRoute:v.routeCompliance === 'OFF_ROUTE',
    }, geometry:{ type:'Point', coordinates:[v.position.longitude,v.position.latitude] },
  })) };
}

@Component({
  selector: 'app-operator-group-map',
  standalone: true,
  imports: [IonButton, IonIcon],
  encapsulation: ViewEncapsulation.None,
  template: `
    <div class="operator-map-frame">
      <div #container class="operator-map-canvas" aria-label="Current permitted jeepney positions" role="img"></div>
      <ion-button class="operator-map-recenter" fill="solid" aria-label="Fit current vehicles" (click)="fit()">
        <ion-icon slot="icon-only" name="locate-outline" aria-hidden="true" />
      </ion-button>
      <div class="operator-map-attribution"><a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></div>
      @if (failed()) {
        <div class="operator-map-message" role="status">Map unavailable. The current vehicle list remains available.</div>
      } @else if (loading()) {
        <div class="operator-map-message" role="status">Loading map tiles… Vehicle list is available below.</div>
      } @else if (!vehicles().length) {
        <div class="operator-map-message" role="status">No fresh positions to display.</div>
      }
    </div>
  `,
  styleUrl: './operator-group-map.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OperatorGroupMapComponent implements AfterViewInit, OnChanges, OnDestroy {
  readonly vehicles = input.required<readonly GroupLiveVehicle[]>();
  readonly markerSelected = output<string>();
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  private readonly createMap = inject(OPERATOR_MAP_FACTORY);
  protected readonly failed = signal(false);
  protected readonly loading = signal(true);
  private map?: MapLibreMap;
  private resize?: ResizeObserver;
  private timer?: ReturnType<typeof setTimeout>;
  private destroyed = false;
  private ready = false;
  private fitted = false;

  constructor() { addIcons({locateOutline}); }
  ngAfterViewInit(): void { void this.initialize(); }
  ngOnChanges(): void { this.render(); }
  ngOnDestroy(): void {
    this.destroyed = true; clearTimeout(this.timer); this.resize?.disconnect(); this.map?.remove();
  }

  protected fit(): void {
    if (!this.ready || !this.map || !this.vehicles().length) return;
    const pts = this.vehicles().map(v => v.position);
    const lngs = pts.map(p => p.longitude), lats = pts.map(p => p.latitude);
    this.map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]],
      {padding:45,maxZoom:15,duration:0});
    this.fitted = true;
  }
  private async initialize(): Promise<void> {
    try {
      const map = await this.createMap(this.container().nativeElement);
      if (this.destroyed) { map.remove(); return; }
      this.map = map;
      this.timer = setTimeout(() => { if (!this.ready && !this.destroyed) this.failed.set(true); this.loading.set(false); }, 12_000);
      const onReady = () => {
        if (this.destroyed || this.ready) return;
        map.addSource('operator-vehicles', {type:'geojson', data:groupGeoJson(this.vehicles())});
        map.addLayer({id:'operator-vehicle-points',type:'circle',source:'operator-vehicles',paint:{
          'circle-radius':8,'circle-color':['get','color'],
          'circle-stroke-color':['case',['get','offRoute'],'#b42318','#ffffff'],'circle-stroke-width':3,
        }});
        map.on('click','operator-vehicle-points',ev => {
          const id: unknown = ev.features?.[0]?.properties?.['jeepneyId'];
          if (typeof id === 'string' && this.vehicles().some(v => v.jeepneyId === id)) this.markerSelected.emit(id);
        });
        this.ready = true; clearTimeout(this.timer); this.failed.set(false); this.loading.set(false); this.render();
      };
      if (map.isStyleLoaded()) onReady(); else map.once('load',onReady);
      if (typeof ResizeObserver !== 'undefined') {
        this.resize = new ResizeObserver(() => { if (!this.destroyed) map.resize(); });
        this.resize.observe(this.container().nativeElement);
      }
    } catch { if (!this.destroyed) { this.failed.set(true); this.loading.set(false); } }
  }
  private render(): void {
    if (!this.ready || this.destroyed) return;
    const source = this.map?.getSource<GeoJSONSource>('operator-vehicles');
    source?.setData(groupGeoJson(this.vehicles()));
    if (!this.vehicles().length) this.fitted = false;
    else if (!this.fitted) this.fit();
  }
}
