import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { Viewer } from './viewer';

it('retains both Viewer grid slots when the second question returns first', async () => {
  TestBed.configureTestingModule({providers:[provideRouter(routes),provideHttpClient(),provideHttpClientTesting()]});
  const harness = await RouterTestingHarness.create();
  const id = 'a'.repeat(32);
  const keys = ['b'.repeat(32),'c'.repeat(32)];
  await harness.navigateByUrl('/view/'+id, Viewer);
  const http = TestBed.inject(HttpTestingController);
  http.expectOne(r => r.url.endsWith('/published/'+id)).flush({
    id, name:'Sales', is_published:true, config:{schemaVersion:1, title:'Sales',
      widgets: keys.map((key,i) => ({id:'card'+i,type:'statistic-card',title:'Revenue',
        binding:{value:'q'+key+'.scalar0'},layout:{column:i*6+1,row:1,columnSpan:6,rowSpan:3}}))},
  });
  harness.detectChanges();
  const request = (key:string) => http.expectOne(r => r.url.endsWith('/questions/'+key+'/run'));
  const payload = {columns:[{name:'amount',type:'number'}],rows:[{amount:42}],scope:'database'};
  request(keys[1]).flush(payload);
  harness.detectChanges();
  const slot = () => harness.routeNativeElement!.querySelector('[data-widget-id=card0]');
  const before = slot();
  expect(before?.textContent).toContain('Refreshing');
  expect(harness.routeNativeElement!.querySelector('[data-widget-id=card1]')?.textContent).toContain('42');
  request(keys[0]).flush(payload);
  harness.detectChanges();
  expect(slot()).toBe(before);
  expect(slot()?.textContent).toContain('42');
});
