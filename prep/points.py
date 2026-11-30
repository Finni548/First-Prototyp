# Alle Gletscher von 1973 als Punkte: Lage, Fläche 1973, ob bis 2016 verschwunden (GLAMOS vanished glaciers)
import shapefile, csv, json, collections
from shapely.geometry import shape
from shapely.ops import unary_union
from pyproj import Transformer
D="/mnt/user-data/uploads/Data/"
tr=Transformer.from_crs(2056,4326,always_xy=True)
r=shapefile.Reader(D+"inventory_sgi1973_r1976/SGI_1973",encoding="latin1")
geo=collections.defaultdict(list)
for sr in r.iterShapeRecords():
    g=shape(sr.shape.__geo_interface__)
    if not g.is_valid: g=g.buffer(0)
    geo[sr.record["SGI"]].append(g)
van={}
with open(D+"vanishedglaciers_sgi1973-sgi2016_r2025/vanishedglaciers_sgi1973-sgi2016_r2025.csv") as f:
    for x in csv.DictReader(f):
        if x["vanished"]=="true": van[x["SGI"]] = van.get(x["SGI"], True) and x["small"]=="true"
pts=[]
for sid,gs in geo.items():
    u=unary_union(gs); c=u.representative_point(); lo,la=tr.transform(c.x,c.y)
    st = 0 if sid not in van else (2 if van[sid] else 1)   # 0 = gibt es noch, 1 = verschwunden, 2 = verschwunden (< 0.01 km²)
    pts += [round(lo,4), round(la,4), round(u.area/1e6,3), st]
print(len(pts)//4, sum(1 for i in range(3,len(pts),4) if pts[i]==1), sum(1 for i in range(3,len(pts),4) if pts[i]==2))
open("/home/claude/v2/js/glamos-points.js","w").write("/* Alle Gletscher 1973 als Punkte [lon, lat, Fläche 1973 km², Status 0 = noch da, 1 = bis 2016 verschwunden, 2 = verschwunden, < 0.01 km²] – prep/points.py */\nwindow.GLAMOS_POINTS = "+json.dumps(pts,separators=(",",":"))+";\n")
