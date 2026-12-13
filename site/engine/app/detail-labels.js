/* 实景的图钉、纸条和手绘标注均存为所属地点内的米制坐标。 */
(function (G) {
    'use strict';
    const prefixes = {city:'c:', fort:'f:', wonder:'w:', natural:'nat:', work:'wk:', heritage:'heritage:'};
    class DetailLabels {
        constructor(detail, layer) {
            const site = layer.site;
            this.detail = detail;
            this.layer = layer;
            this.site = site;
            this.key = prefixes[site.kind] + site.id + (site.kind === 'work' ? ':s' + site.segIndex : '');
            this.name = detail.title(site);
            this.cv = detail.map.cv;
            this.x = layer.x || 0;
            this.y = layer.y || 0;
            // 同一片湖泊或冰原可从多处下钻。用固定地标作原点，避免图钉跟随入口移动。
            if (detail.area && layer === detail) {
                const f = detail.frame, p = site.item;
                this.x = (detail.wrap(p.x, f.originX) - f.originX) * f.metresX;
                this.y = (p.y - f.originY) * f.metresY;
            }
        }
        get vw() { return this.camera.w; }
        get vh() { return this.camera.h; }
        get view() {
            const c = this.camera;
            return {x:c.w / 2 + (this.x - c.cx) * c.s, y:c.h / 2 + (this.y - c.cy) * c.s, s:c.s};
        }
        fitScale() { return Math.min(this.vw, this.vh) / (2 * this.site.radius); }
        zoomRel() { return this.camera.s / this.fitScale(); }
        stopMotion() {
            this.detail.map.stopMotion();
            this.detail.glide = null;
        }
        setScaleAt(s, x, y) { this.detail.map.setScaleAt(s * this.detail.metres, x, y); }
        scheduleFrame() { this.detail.map.scheduleFrame(); }
        draw() { this.detail.map.draw(); }
        // 从标签清单定位时只移动实景镜头，不触发世界地图的地点跳转。
        flyTo(x, y, rel) {
            const d = this.detail, m = d.map;
            this.stopMotion();
            const scale = Math.max(rel * this.fitScale(), 2 * d.entry.base / d.metres);
            this.setScaleAt(scale, this.vw / 2, this.vh / 2);
            const c = d.camera;
            m.view.x += (c.cx - this.x - x) * c.s;
            m.view.y += (c.cy - this.y - y) * c.s;
            m.clamp();
            this.camera = d.camera;
            m.draw();
        }
    }
    G.DetailLabels = DetailLabels;
})(window);
