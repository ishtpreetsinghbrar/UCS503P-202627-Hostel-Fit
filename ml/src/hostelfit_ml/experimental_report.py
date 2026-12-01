"""Render only aggregate measurements. No participant or catalogue identifiers."""
from html import escape
from statistics import mean


def render(report):
    runs=report["runs"]
    def pct(v):
        return "—" if v is None else f"{100*v:.1f}%"
    def table(head,rows):
        return "<table><thead><tr>"+"".join(f"<th>{escape(str(h))}</th>" for h in head)+"</tr></thead><tbody>"+"".join(
            "<tr>"+"".join(f"<td>{escape(str(v))}</td>" for v in row)+"</tr>" for row in rows)+"</tbody></table>"
    html=["<!doctype html><html lang=en><meta charset=utf-8><title>MealRank synthetic benchmark</title><style>body{font:16px/1.5 system-ui;max-width:90rem;margin:auto;padding:2rem}table{border-collapse:collapse;margin-bottom:2rem}td,th{text-align:left;border-bottom:1px solid #aaa;padding:.4rem .65rem}svg{background:#eee}</style><h1>MealRank v0.2 · Synthetic benchmark</h1>",
          "<p>Validation-selected candidate: "+escape(report["selection"]["selected"])+". All results use fictional comparative prompts. Coverage counts all slates.</p>"]
    for r in runs:
        m=r["manifest"]
        html.append(f"<h2>Seed {r['seed']}</h2><p>{m['observations']} explicit ratings across {m['slates']} slates. Train / validation / test: {m['splitCounts']['train']} / {m['splitCounts']['validation']} / {m['splitCounts']['test']}.</p>")
        rows=[]
        for name,v in r["test"].items():
            o=v["overall"]
            rows.append([name,pct(r["validation"][name]["overall"]["accuracy"]),f"{o['correct']}/{o['pairs']}",pct(o["accuracy"]),
                         " – ".join(pct(x) for x in v["participantBootstrap95"]),pct(o["ndcg3"]),pct(o["mrr"]),pct(o["coverage"]),pct(o["fallback"]),
                         f"{o['latencyUsP50']:.1f} / {o['latencyUsP95']:.1f}"])
        html.append(table(["Method","Validation accuracy","Correct / judged pairs","Test accuracy","Participant bootstrap 95%","NDCG@3","MRR","Coverage","Fallback","p50 / p95 µs"],rows))
        names=list(r["test"])
        html.append("<h3>Test slices · pairwise accuracy / coverage</h3>"+table(["Slice","Slates",*names],[
            [tag,r["test"][names[0]]["groups"][tag]["slates"],*[pct(r["test"][n]["groups"][tag]["accuracy"])+" / "+pct(r["test"][n]["groups"][tag]["coverage"]) for n in names]]
            for tag in r["test"][names[0]]["groups"]]))
        html.append(table(["Candidate","Parameters","JSON bytes","Seconds","Traced peak KiB","Best / total epochs"],[
            [n,t["parameters"],t["bytes"],f"{t['seconds']:.2f}",round(t["pythonTracedPeakBytes"]/1024),f"{t['bestEpoch']} / {t['epochs']}"] for n,t in r["training"].items()]))
        for n,t in r["training"].items():
            trace=t["trace"]
            low=min(min(v) for v in trace);high=max(max(v) for v in trace)
            html.append(f"<figure><figcaption>{n}: train (blue, regularized) and validation (orange, unregularized) logistic loss. Epoch 1–{len(trace)}, vertical range {low:.3f}–{high:.3f}.</figcaption><svg width='320' height='90' role='img' aria-label='Loss by epoch'>")
            for col,color in enumerate(("#164da1","#a73e00")):
                line=" ".join(f"{4+i*312/max(1,len(trace)-1):.1f},{85-(row[col]-low)*80/max(1e-12,high-low):.1f}" for i,row in enumerate(trace))
                html.append(f"<polyline fill='none' stroke='{color}' stroke-width='2' points='{line}'/>")
            html.append("</svg></figure>")
    return "".join(html)+"</html>"
