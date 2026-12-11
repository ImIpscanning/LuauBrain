import {afterEach,expect,it,vi} from 'vitest';
import {useApp} from './app';
afterEach(()=>{vi.restoreAllMocks();useApp.setState({hasUnsavedChanges:false,view:'dashboard',projectId:null,focusId:null});});
it('keeps the selected project and view when discarding a draft is rejected',()=>{
  vi.spyOn(window,'confirm').mockReturnValue(false);
  useApp.setState({hasUnsavedChanges:true,view:'memory',projectId:'a'});
  useApp.getState().setProject('b');useApp.getState().go('dashboard');
  expect(useApp.getState()).toMatchObject({projectId:'a',view:'memory',hasUnsavedChanges:true});
});
it('allows navigation when the user explicitly discards the draft',()=>{
  vi.spyOn(window,'confirm').mockReturnValue(true);useApp.setState({hasUnsavedChanges:true,view:'memory'});
  useApp.getState().go('dashboard');expect(useApp.getState()).toMatchObject({view:'dashboard',hasUnsavedChanges:false});
});
