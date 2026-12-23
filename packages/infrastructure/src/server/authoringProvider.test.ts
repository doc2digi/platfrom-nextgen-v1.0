import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
const mocks=vi.hoisted(()=>({release:vi.fn(async()=>{}),reserve:vi.fn(),generate:vi.fn()}));
vi.mock('../aiProtection',()=>({AIProtectionError:class extends Error {constructor(message:string,public status:number){super(message);}},measureAIInput:()=>100,reserveAICall:mocks.reserve,protectAI:(v:unknown)=>v}));
vi.mock('@google/genai',()=>({GoogleGenAI:class {models={generateContent:mocks.generate};}}));
import {generateStudioJson,studioProviderConfig} from './authoringProvider';
describe('Interactive Studio provider transport',()=>{
 beforeEach(()=>{vi.stubEnv('INTERACTIVE_STUDIO_PROVIDER','openai');vi.stubEnv('OPENAI_TEXT_MODEL','example-model');vi.stubEnv('OPENAI_API_KEY','fake-test-only');mocks.reserve.mockResolvedValue(mocks.release);mocks.release.mockClear();mocks.reserve.mockClear();});
 afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
 it('defaults to Gemini and requires explicit OpenAI model configuration',()=>{expect(studioProviderConfig({})).toMatchObject({provider:'gemini'});expect(()=>studioProviderConfig({INTERACTIVE_STUDIO_PROVIDER:'openai'})).toThrow();expect(()=>studioProviderConfig({INTERACTIVE_STUDIO_PROVIDER:'other'})).toThrow();});
 it('requests JSON only from fixed OpenAI endpoint, reserves usage and releases lease',async()=>{
  const fetchMock=vi.fn(async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"title":"Lesson"}'}}]}),{status:200}));vi.stubGlobal('fetch',fetchMock);
  expect(await generateStudioJson('teacher','Return JSON')).toEqual({title:'Lesson'});
  expect(mocks.reserve).toHaveBeenCalledWith('teacher',100,8000);expect(mocks.release).toHaveBeenCalledOnce();
  const [url,options]=fetchMock.mock.calls[0] as unknown as [string,RequestInit];expect(url).toBe('https://api.openai.com/v1/chat/completions');const body=JSON.parse(String(options.body));expect(body).toMatchObject({response_format:{type:'json_object'},store:false,model:'example-model'});expect(body.safety_identifier).not.toBe('teacher');
 });
 it('rejects truncated JSON, malformed output and provider quota without leaking raw response',async()=>{
  const f=vi.fn();vi.stubGlobal('fetch',f);f.mockResolvedValueOnce(new Response(JSON.stringify({choices:[{finish_reason:'length',message:{content:'{"x"'}}]})));
  await expect(generateStudioJson('teacher','JSON')).rejects.toMatchObject({status:422});
  f.mockResolvedValueOnce(new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'not json'}}]})));
  await expect(generateStudioJson('teacher','JSON')).rejects.toMatchObject({status:422});
  f.mockResolvedValueOnce(new Response('private provider diagnostic',{status:429}));await expect(generateStudioJson('teacher','JSON')).rejects.toMatchObject({status:429});expect(mocks.release).toHaveBeenCalledTimes(3);
 });
 it('uses the configured Gemini model and JSON MIME type',async()=>{
  vi.stubEnv('INTERACTIVE_STUDIO_PROVIDER','gemini');vi.stubEnv('GEMINI_TEXT_MODEL','gemini-test');vi.stubEnv('GEMINI_API_KEY','fake-key');mocks.generate.mockResolvedValue({text:'{"title":"Gemini"}'});
  expect(await generateStudioJson('teacher','JSON')).toEqual({title:'Gemini'});expect(mocks.generate).toHaveBeenCalledWith(expect.objectContaining({model:'gemini-test',config:{responseMimeType:'application/json',maxOutputTokens:8000}}));
 });
});
