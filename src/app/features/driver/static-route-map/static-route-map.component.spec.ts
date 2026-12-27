import { TestBed } from '@angular/core/testing';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';

import { STATIC_ROUTE_MAP_FACTORY, StaticRouteMapComponent, type StaticRouteMapFactory } from './static-route-map.component';

describe('StaticRouteMapComponent', () => {
  type Mock = ReturnType<typeof vi.fn>;
  let map: Record<string, Mock>;
  let source: { setData: Mock };
  let resizeCallback: (() => void) | undefined;
  let disconnect: Mock;
  let observe: Mock;

  const render = async (factory: StaticRouteMapFactory = async () => map as unknown as MapLibreMap) => {
    TestBed.configureTestingModule({
      imports: [StaticRouteMapComponent],
      providers: [{ provide: STATIC_ROUTE_MAP_FACTORY, useValue: factory }],
    });
    const fixture = TestBed.createComponent(StaticRouteMapComponent);
    fixture.componentRef.setInput('paths', [[[123.89, 10.29], [123.91, 10.33]], [[123.91,10.33],[123.90,10.31],[123.89,10.29]]]);
    fixture.componentRef.setInput('routeColor', '#E53935');
    fixture.componentRef.setInput('mapLabel', 'Official route map T01');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(() => {
    source = { setData: vi.fn() };
    map = {
      loaded: vi.fn(() => true),
      once: vi.fn((_event: string, callback: () => void) => callback()),
      getSource: vi.fn(() => undefined),
      addSource: vi.fn(),
      addLayer: vi.fn(),
      setPaintProperty: vi.fn(),
      fitBounds: vi.fn(),
      resize: vi.fn(),
      easeTo: vi.fn(),
      remove: vi.fn(),
    };
    disconnect = vi.fn();
    observe = vi.fn();
    class FakeResizeObserver {
      constructor(callback: () => void) {
        resizeCallback = callback;
      }
      observe = observe;
      disconnect = disconnect;
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('draws official geometry, fits/recenters, resizes and cleans up', async () => {
    const fixture = await render();
    expect(map['addSource']).toHaveBeenCalledWith('official-route', expect.objectContaining({ type: 'geojson' }));
    const collection = map['addSource'].mock.calls[0][1].data;
    expect(collection.features.filter((f: {geometry:{type:string}}) => f.geometry.type === 'LineString')).toHaveLength(2);
    expect(map['addLayer']).toHaveBeenCalledTimes(2);
    expect(map['fitBounds']).toHaveBeenCalledTimes(1);
    expect(observe).toHaveBeenCalled();

    (fixture.componentInstance as unknown as { recenter(): void }).recenter();
    expect(map['fitBounds']).toHaveBeenCalledTimes(2);
    resizeCallback?.();
    expect(map['resize']).toHaveBeenCalledTimes(1);

    map['getSource'].mockReturnValue(source as unknown as GeoJSONSource);
    fixture.componentRef.setInput('paths', [[[123.88, 10.28], [123.92, 10.34]]]);
    fixture.componentRef.setInput('routeColor', '#1565C0');
    fixture.detectChanges();
    expect(source.setData).toHaveBeenCalled();
    expect(map['setPaintProperty']).toHaveBeenCalledWith('official-route-line', 'line-color', '#1565C0');

    fixture.destroy();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(map['remove']).toHaveBeenCalledTimes(1);
  });

  it('removes a map whose asynchronous factory resolves after destruction', async () => {
    let resolveFactory!: (value: MapLibreMap) => void;
    const factory = vi.fn(() => new Promise<MapLibreMap>((resolve) => (resolveFactory = resolve)));
    TestBed.configureTestingModule({
      imports: [StaticRouteMapComponent],
      providers: [{ provide: STATIC_ROUTE_MAP_FACTORY, useValue: factory }],
    });
    const fixture = TestBed.createComponent(StaticRouteMapComponent);
    fixture.componentRef.setInput('paths', [[[123.89, 10.29], [123.91, 10.33]], [[123.91,10.33],[123.90,10.31],[123.89,10.29]]]);
    fixture.componentRef.setInput('routeColor', '#E53935');
    fixture.componentRef.setInput('mapLabel', 'Official route map T01');
    fixture.detectChanges();
    fixture.destroy();
    resolveFactory(map as unknown as MapLibreMap);
    await new Promise((resolve) => setTimeout(resolve));
    expect(map['remove']).toHaveBeenCalledTimes(1);
    expect(map['addSource']).not.toHaveBeenCalled();
    expect(observe).not.toHaveBeenCalled();
  });

  it('draws real geometry and measured positions on a labelled route-only fallback when tiles fail', async () => {
    const events: Record<string, () => void> = {};
    map['once'].mockImplementation((event: string, callback: () => void) => { events[event] = callback; });
    map['on'] = vi.fn((event: string, callback: () => void) => { events[event] = callback; });
    map['setStyle'] = vi.fn(() => events['style.load']?.());
    const fixture = await render();
    fixture.componentRef.setInput('vehicles', [{ id:'v1',plate:'TEST 123',color:'#123456',own:true,longitude:123.9,latitude:10.3,heading:0,fixTime:'2026-12-23T08:00:00Z'}]);
    fixture.detectChanges();
    events['error']();
    fixture.detectChanges();
    expect(map['setStyle']).toHaveBeenCalledWith(expect.objectContaining({sources:{}}), {diff:false});
    expect(map['addSource']).toHaveBeenCalledWith('official-route', expect.anything());
    expect(map['addSource']).toHaveBeenCalledWith('driver-vehicles', expect.objectContaining({data:expect.objectContaining({features:[expect.objectContaining({geometry:{type:'Point',coordinates:[123.9,10.3]}})]})}));
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Road background unavailable');
    map['getSource'].mockReturnValue(source);
    fixture.componentRef.setInput('vehicles', []);
    fixture.detectChanges();
    expect(source.setData).toHaveBeenCalledWith({type:'FeatureCollection',features:[]});
  });

  it('fits all fresh group vehicles when there is no official route; recenter uses only current points', async () => {
    const fixture = await render();
    fixture.componentRef.setInput('paths', []);
    const first = {id:'v1',plate:'TEST 123',color:'#D97706',own:true,longitude:123.9025,latitude:10.306,heading:32,fixTime:'2026-12-23T08:00:00Z'};
    const second = {...first,id:'v2',plate:'OTHER 222',own:false,longitude:123.909,latitude:10.319};
    fixture.componentRef.setInput('vehicles', [first, second]);
    fixture.detectChanges();
    expect(map['fitBounds']).toHaveBeenLastCalledWith([[123.9025,10.306],[123.909,10.319]], {animate:false,maxZoom:15,padding:{top:window.innerWidth<=360?120:64,bottom:64,left:40,right:40}});
    // The second vehicle expires; no stale bounds should be retained.
    fixture.componentRef.setInput('vehicles', [first]);
    fixture.detectChanges();
    (fixture.componentInstance as unknown as { recenter(): void }).recenter();
    expect(map['easeTo']).toHaveBeenLastCalledWith({center:[123.9025,10.306],zoom:13,duration:0});
    fixture.componentRef.setInput('vehicles', []);
    fixture.detectChanges();
    const previous = map['fitBounds'].mock.calls.length;
    (fixture.componentInstance as unknown as { recenter(): void }).recenter();
    expect(map['fitBounds']).toHaveBeenCalledTimes(previous);
  });

  it('keeps route details usable when MapLibre initialization fails', async () => {
    const fixture = await render(async () => Promise.reject(new Error('WebGL unavailable')));
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('official route details remain available');
    expect(map['addSource']).not.toHaveBeenCalled();
  });
  it('keeps follow intent during a missing fix without retaining a stale marker or panning, then resumes the same jeepney', async()=>{
    const events:Record<string,()=>void>={};
    map['on']=vi.fn((event:string,callback:()=>void)=>{events[event]=callback;});
    const fixture=await render();
    const own={id:'v1',plate:'TEST 123',color:'#123456',own:true,longitude:123.9,latitude:10.3,heading:42,fixTime:'2026-12-23T08:00:00Z'};
    fixture.componentRef.setInput('vehicles',[own]);fixture.detectChanges();
    const component=fixture.componentInstance as unknown as {follow():void;recenter():void;followingId:()=>string|null};
    component.follow();fixture.detectChanges();
    expect(component.followingId()).toBe('v1');expect(map['easeTo']).toHaveBeenLastCalledWith({center:[123.9,10.3],bearing:42,zoom:16,duration:400});
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Stop following');
    map['getSource'].mockReturnValue(source);
    const cameraCalls=map['easeTo'].mock.calls.length,fitCalls=map['fitBounds'].mock.calls.length;
    fixture.componentRef.setInput('vehicles',[]);fixture.detectChanges();
    expect(source.setData).toHaveBeenCalledWith({type:'FeatureCollection',features:[]});
    expect(component.followingId()).toBe('v1');expect(map['easeTo']).toHaveBeenCalledTimes(cameraCalls);
    component.recenter();expect(map['fitBounds']).toHaveBeenCalledTimes(fitCalls);
    const fresh={...own,longitude:123.901,heading:50,fixTime:'2026-12-23T08:00:10Z'};
    fixture.componentRef.setInput('vehicles',[fresh]);fixture.detectChanges();
    expect(map['easeTo']).toHaveBeenLastCalledWith({center:[123.901,10.3],bearing:50,zoom:16,duration:500});
    const currentCalls=map['easeTo'].mock.calls.length;
    fixture.componentRef.setInput('vehicles',[{...fresh}]);fixture.detectChanges();expect(map['easeTo']).toHaveBeenCalledTimes(currentCalls);
    component.recenter();expect(map['easeTo']).toHaveBeenLastCalledWith({center:[123.901,10.3],bearing:50,zoom:16,duration:400});
    events['dragstart']();fixture.detectChanges();expect(component.followingId()).toBe(null);
    component.follow();fixture.detectChanges();expect(component.followingId()).toBe('v1');
    fixture.componentRef.setInput('vehicles',[{...fresh,id:'v2'}]);fixture.detectChanges();expect(component.followingId()).toBe(null);
  });

});
