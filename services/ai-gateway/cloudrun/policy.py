import math

def rank(query, vectors):
    def cosine(v):
        if len(v) != len(query): raise ValueError('dimension mismatch')
        a,b=math.hypot(*query),math.hypot(*v)
        return sum(x*y for x,y in zip(query,v))/(a*b) if a and b else 0.0
    return sorted(enumerate(map(cosine,vectors)),key=lambda x:-x[1])

def quota_allowed(user_used, global_used, units, user_limit, global_limit):
    return units > 0 and user_used+units <= user_limit and global_used+units <= global_limit
