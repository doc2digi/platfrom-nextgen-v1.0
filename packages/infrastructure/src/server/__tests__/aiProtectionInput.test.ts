import {expect,test,vi} from 'vitest';
const state=vi.hoisted(()=>({get:vi.fn().mockResolvedValue({data:()=>({})}),set:vi.fn()}));
vi.mock('../firebaseRuntime',()=>({adminFirestore:{collection:()=>({doc:()=>({})}),runTransaction:async(fn:any)=>fn({get:state.get,set:state.set})}}));
vi.mock('../organizationAccess',()=>({resolveActiveOrganizationMembership:vi.fn()}));
import {measureAIInput,protectAI} from '../aiProtection';
const input=(size:number)=>({model:'test-model',contents:[{role:'user',parts:[{text:'Explain this computing diagram.'},{inlineData:{mimeType:'image/jpeg',data:Buffer.alloc(size,1).toString('base64')}}]}],config:{maxOutputTokens:1000}});
test('normal PDF page previews pass the real protection wrapper and reach the provider',async()=>{
 const generate=vi.fn().mockResolvedValue({text:'visual explanation'}),params=input(180000);
 expect(()=>measureAIInput(params)).toThrow(/too large/);
 const ai=protectAI({models:{generateContent:generate}} as any,'author',undefined,{maxInlineImageBytes:450000});
 await expect(ai.models.generateContent(params)).resolves.toEqual({text:'visual explanation'});
 expect(generate).toHaveBeenCalledOnce();expect(generate.mock.calls[0][0].contents).toEqual(params.contents);
});
test('the image allowance does not relax text, image-count, type or byte limits',()=>{
 expect(()=>measureAIInput(input(450001),{maxInlineImageBytes:450000})).toThrow(/image is too large/);
 const text=input(100);text.contents[0].parts[0].text='x'.repeat(80001);expect(()=>measureAIInput(text,{maxInlineImageBytes:450000})).toThrow(/input is too large/);
 const duplicate=input(100);duplicate.contents[0].parts.push(duplicate.contents[0].parts[1]);expect(()=>measureAIInput(duplicate,{maxInlineImageBytes:450000})).toThrow(/image is too large/);
 const bad=input(100);bad.contents[0].parts[1].inlineData!.mimeType='image/svg+xml';expect(()=>measureAIInput(bad,{maxInlineImageBytes:450000})).toThrow(/supported page image/);
});
test('oversized images are rejected before reserving AI availability or calling a provider',async()=>{
 state.get.mockClear();const generate=vi.fn();const ai=protectAI({models:{generateContent:generate}} as any,'author',undefined,{maxInlineImageBytes:450000});await expect(ai.models.generateContent(input(500000))).rejects.toMatchObject({status:413});expect(generate).not.toHaveBeenCalled();expect(state.get).not.toHaveBeenCalled();
});
