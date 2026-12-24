"""Vista de prueba de la criatura."""
import sys, os, math, time; sys.path.insert(0, os.path.dirname(__file__))
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
import mundo as w
from mathutils import Vector
s=bpy.context.scene; s.render.engine='CYCLES'
amb=dict(densidad=.0004,niebla=(.004,.007,.012))
t=time.time(); c=w.leviatan(amb,boca=.6); print('malla',round(time.time()-t,1)); w.abrir(c,.8); c["brillo"].default_value=.5
def luz(p,e,col,r=6):
    l=bpy.data.lights.new('l','AREA'); l.energy=e; l.color=col; l.size=r; o=bpy.data.objects.new('l',l); o.location=p; s.collection.objects.link(o); w.mirar(o,(0,-10,-5))
luz((-50,-60,60),90000,(.6,.75,1),20); luz((60,10,30),60000,(.5,.7,1),20)
wd=bpy.data.worlds.new('w'); s.world=wd; wd.use_nodes=True; wd.node_tree.nodes['Background'].inputs[0].default_value=(.01,.014,.02,1)
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera=cam; cam.data.lens=40
s.render.resolution_x=s.render.resolution_y=600; s.cycles.samples=16; s.cycles.use_denoising=True; s.cycles.max_bounces=3
for i,p in enumerate([(0,-125,-6),(-85,-75,12)]):
    cam.location=p; w.mirar(cam,(0,-8,-10)); s.render.filepath=sys.argv[1]+f'v{i}.png'; bpy.ops.render.render(write_still=True)
