import {beforeEach,expect,test,vi} from 'vitest';
const request=vi.hoisted(()=>vi.fn());
vi.mock('../platformAdminService',()=>({platformFetch:request}));
import {loadLessonPreview} from '../lessonPreviewService';
beforeEach(()=>{vi.clearAllMocks();request.mockResolvedValue({ok:true,json:async()=>({title:'Published title',description:'Description',thumbnailUrl:'/images/thumb.jpg',durationSeconds:60})});});
test('official production links request metadata through the local authenticated endpoint',async()=>{
 const signal=new AbortController().signal;
 const data=await loadLessonPreview('https://vlearn.cogverseai.com/embed/dep_123',signal);
 expect(request).toHaveBeenCalledWith('/api/deployments/dep_123/preview?sourceOrigin=https%3A%2F%2Fvlearn.cogverseai.com',{signal});
 expect(data.thumbnailUrl).toBe('https://vlearn.cogverseai.com/images/thumb.jpg');
});
test('deployment IDs stay local and foreign links are rejected without fetching',async()=>{
 const signal=new AbortController().signal;
 await loadLessonPreview('dep_123',signal);expect(request).toHaveBeenCalledWith('/api/deployments/dep_123/preview',{signal});
 request.mockClear();await expect(loadLessonPreview('https://evil.test/embed/id',signal)).rejects.toThrow();expect(request).not.toHaveBeenCalled();
});
