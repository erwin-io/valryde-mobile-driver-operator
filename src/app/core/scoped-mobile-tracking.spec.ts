import '@angular/compiler';
import { HttpErrorResponse } from '@angular/common/http';
import { type Observable, map, of, throwError, timer } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeSnapshot, scopedTracking, type TrackingView } from './scoped-mobile-tracking';

const id = 'a1111111-1111-4111-8111-111111111111';
const jeepney = 'a2222222-2222-4222-8222-222222222222';
const now = '2026-12-22T04:20:00Z';
const position = { latitude: 10.31, longitude: 123.9, heading: 42, fixTime: now };
const v = { jeepneyId: jeepney, routeId: id, directionId: id, routeCompliance: 'ON_ROUTE',
  position, availableUntil: '2026-12-22T04:20:04Z' };
const payload = { schemaVersion: 1, availability: 'AVAILABLE', scope: { kind: 'route-direction', id },
  snapshotAt: now, vehicles: [v] };
describe('scoped REST tracking', () => {
  afterEach(() => vi.useRealTimers());
  it('allowlists DTO fields and rejects cross-scope, duplicate and future coordinates', () => {
    expect(decodeSnapshot({ ...payload, vehicles: [{ ...v, plate: 'SECRET' }] }, 'route-direction', id).vehicles)
      .toEqual([v]);
    expect(() => decodeSnapshot(payload, 'fleet-group', id)).toThrow();
    expect(() => decodeSnapshot({ ...payload, vehicles: [v, v] }, 'route-direction', id)).toThrow();
    expect(() => decodeSnapshot({ ...payload, vehicles: [{ ...v, position: { ...position, fixTime: '2026-12-22T04:21:00Z' } }] }, 'route-direction', id)).toThrow();
  });
  it('rejects wrong driver assignment, duplicate and invalid fixtures', () => {
    const own = { ...payload, scope: { kind: 'driver-self', id: jeepney } };
    expect(decodeSnapshot(own, 'driver-self', jeepney).vehicles).toEqual([v]);
    expect(() => decodeSnapshot(own, 'driver-self', id)).toThrow();
    expect(() => decodeSnapshot({ ...own, vehicles: [v,v] }, 'driver-self', jeepney)).toThrow();
    expect(() => decodeSnapshot({ ...own, vehicles: [{ ...v, jeepneyId:id }] }, 'driver-self', jeepney)).toThrow();
    expect(() => decodeSnapshot({ ...own, vehicles: [{ ...v, position:{...position, latitude:99} }] }, 'driver-self', jeepney)).toThrow();
  });
  it('preserves a route-wide off-route observation without fabricating a direction', () => {
    const row = {...v, directionId:null, routeCompliance:'OFF_ROUTE'};
    const own = {...payload,scope:{kind:'driver-self',id:jeepney},vehicles:[row]};
    expect(decodeSnapshot(own,'driver-self',jeepney).vehicles).toEqual([row]);
    expect(() => decodeSnapshot({...own,vehicles:[{...row,routeId:'not-a-route'}]},'driver-self',jeepney)).toThrow();
  });
  it('expires delayed fixes independently while fresh peers remain visible', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout','setInterval','clearTimeout','clearInterval','performance'] });
    const other = { ...v, jeepneyId: id, availableUntil:'2026-12-22T04:21:00Z' };
    const group = { ...payload, scope:{kind:'fleet-group',id}, vehicles:[v,other] };
    const values: TrackingView[] = [];
    const sub = scopedTracking(() => of(group), 'fleet-group', id).subscribe(view=>values.push(view));
    await vi.advanceTimersByTimeAsync(1);
    expect(values.at(-1)?.vehicles).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(4000);
    expect(values.at(-1)?.vehicles.map(p=>p.jeepneyId)).toEqual([id]);
    sub.unsubscribe();
  });
  it('clears expired positions locally and stops polling permanently after permission loss', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'performance'] });
    const seen: TrackingView[] = [];
    const load = vi.fn<() => Observable<unknown>>();
    load.mockImplementationOnce(() => of(payload));
    load.mockImplementation(() => throwError(() => new HttpErrorResponse({ status: 403 })));
    const sub = scopedTracking(load, 'route-direction', id).subscribe(view => seen.push(view));
    await vi.advanceTimersByTimeAsync(1);
    expect(seen.at(-1)?.vehicles).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(4000);
    expect(seen.at(-1)?.vehicles).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(seen.at(-1)?.status).toBe('scope-lost');
    expect(load).toHaveBeenCalledTimes(2);
    expect(sub.closed).toBe(true);
  });
  it('renews a staggered 10s tracker before a 15s lease expires, without overlapping requests or manufacturing fixes', async () => {
    vi.useFakeTimers({toFake:['setTimeout','setInterval','clearTimeout','clearInterval','performance']});
    const epoch=Date.parse(now);
    const visible: TrackingView[]=[];
    const requestTimes: number[]=[];
    const fixTimes=new Set<string>();
    const peer={...v,jeepneyId:id};
    const load=()=>{
      requestTimes.push(performance.now());
      return timer(400).pipe(map(()=>{
        const elapsed=performance.now();
        const snapshotAt=new Date(epoch+elapsed).toISOString();
        const lease=Math.floor(elapsed/5000)*5000+15000;
        const make=(base:typeof v, offset:number)=>{
          const fix=Math.floor((elapsed+offset)/10000)*10000-offset;
          const fixTime=new Date(epoch+fix).toISOString();fixTimes.add(fixTime);
          return {...base,position:{...position,fixTime},availableUntil:new Date(epoch+Math.min(lease,fix+30000)).toISOString()};
        };
        return {...payload,scope:{kind:'fleet-group',id},snapshotAt,vehicles:[make(v,0),make(peer,5000)]};
      }));
    };
    const sub=scopedTracking(load,'fleet-group',id).subscribe(view=>visible.push(view));
    await vi.advanceTimersByTimeAsync(180000);
    expect(visible.length).toBeGreaterThan(8);
    expect(visible.every(view=>view.status==='available'&&view.vehicles.length===2)).toBe(true);
    expect(visible.every(view=>view.vehicles.every(vehicle=>fixTimes.has(vehicle.position.fixTime)))).toBe(true);
    expect(requestTimes.length).toBeLessThanOrEqual(37);
    expect(requestTimes.slice(1).every((t,i)=>t-requestTimes[i]>=5000)).toBe(true);
    sub.unsubscribe();const count=requestTimes.length;
    await vi.advanceTimersByTimeAsync(30000);expect(requestTimes.length).toBe(count);
  });
  it('keeps real expiration strict while the next renewal is delayed, then clears denied scope', async()=>{
    vi.useFakeTimers({toFake:['setTimeout','setInterval','clearTimeout','clearInterval','performance']});
    const seen:TrackingView[]=[];
    const load=vi.fn<()=>Observable<unknown>>().mockImplementationOnce(()=>of(payload))
      .mockImplementation(()=>timer(2000).pipe(map(()=>({...payload,availability:'UNAVAILABLE',vehicles:[]}))));
    const sub=scopedTracking(load,'route-direction',id).subscribe(view=>seen.push(view));
    await vi.advanceTimersByTimeAsync(1000);expect(seen.at(-1)?.vehicles).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(3000);expect(seen.at(-1)?.vehicles).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(3000);expect(seen.at(-1)?.status).toBe('unavailable');
    expect(load).toHaveBeenCalledTimes(2);sub.unsubscribe();
  });

});
