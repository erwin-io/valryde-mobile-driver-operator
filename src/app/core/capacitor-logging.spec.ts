import config from '../../../capacitor.config';
describe('Native bridge payload privacy',()=>{
 it('disables debug and release logging without platform override',()=>{
   expect(config.loggingBehavior).toBe('none');
   expect(config.android?.loggingBehavior ?? config.loggingBehavior).toBe('none');
   expect(config.ios?.loggingBehavior ?? config.loggingBehavior).toBe('none');
 });
});
