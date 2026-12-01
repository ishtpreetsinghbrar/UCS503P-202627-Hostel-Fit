import math
from collections import Counter


def dot(w,x):
    return sum(a*b for a,b in zip(w,x,strict=True))


def sigmoid(z):
    e=math.exp(-abs(z))
    return 1/(1+e) if z>=0 else e/(1+e)


def loss(z,y):
    return max(z,0)-y*z+math.log1p(math.exp(-abs(z)))


def objective(w,rows,l2):
    counts=Counter(r["s"] for r in rows)
    g=[l2*v for v in w]; cost=l2*dot(w,w)/2
    for r in rows:
        z=dot(w,r["x"]); scale=1/(len(counts)*counts[r["s"]])
        cost+=scale*loss(z,r["y"])
        err=scale*(sigmoid(z)-r["y"])
        for j,v in enumerate(r["x"]):
            g[j]+=err*v
    return cost,g


def fit(train,val,c):
    if not 1<=c["epochs"]<=100: raise ValueError("epoch limit")
    # Bound resident training data as well as iterations (no dense N x N arrays).
    if not train or not val or len(train)+len(val)>6000:
        raise ValueError("comparison budget")
    dimension=len(train[0]["x"])
    if not 1<=dimension<=53 or any(len(r["x"])!=dimension for r in train+val):
        raise ValueError("feature memory budget")
    w=[0.0]*dimension; best=None; trace=[]
    for epoch in range(1,c["epochs"]+1):
        cost,g=objective(w,train,c["l2"])
        w=[v-c["learning_rate"]*u for v,u in zip(w,g)]
        validation=sum(loss(dot(w,r["x"]),r["y"]) for r in val)/len(val)
        trace.append([epoch,cost,validation])
        if best is None or validation<best[0]: best=(validation,epoch,w.copy())
    return best[2],best[1],trace
