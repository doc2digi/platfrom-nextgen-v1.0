import math

def generate(prompt, temperature, model, key):
    from litellm import completion
    r = completion(model=model, messages=[{'role':'user','content':prompt}], temperature=temperature, max_tokens=512, api_key=key, timeout=25, num_retries=0)
    usage = r.usage
    return {'text':r.choices[0].message.content or '', 'model':model, 'inputTokens':getattr(usage,'prompt_tokens',None), 'outputTokens':getattr(usage,'completion_tokens',None)}

def embed(texts, model, key):
    from litellm import embedding
    r = embedding(model=model, input=texts, api_key=key, timeout=25, num_retries=0)
    rows = sorted(r.data, key=lambda x:x['index'])
    if [x['index'] for x in rows] != list(range(len(texts))): raise ValueError('invalid embedding indices')
    vectors = [x['embedding'] for x in rows]
    if not vectors or not vectors[0] or any(len(v)!=len(vectors[0]) or not all(math.isfinite(x) for x in v) for v in vectors): raise ValueError('invalid vectors')
    return vectors
