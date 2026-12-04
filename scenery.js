'use strict';

// Original pixel scenery. The two cached skies keep gradients out of the frame loop.
// This classic script deliberately works when index.html is opened from the filesystem.
class SceneryArt {
  static skies = new Map();
  static palettes = new Map();
  static backdrop;
  static backdropKey = '';

  static tint(from, to, amount) {
    const channel = offset => Math.round(parseInt(from.slice(offset, offset + 2), 16) * (1 - amount)
      + parseInt(to.slice(offset, offset + 2), 16) * amount);
    return `#${[1, 3, 5].map(offset => channel(offset).toString(16).padStart(2, '0')).join('')}`;
  }

  static palette(night, forest) {
    const dusk = Math.round(night * 32);
    const trees = Math.round(forest * 16);
    const key = dusk * 17 + trees;
    if (this.palettes.has(key)) return this.palettes.get(key);
    const t = dusk / 32;
    const f = trees / 16;
    const ground = this.tint('#584651', '#2c2e40', t);
    const woodland = this.tint('#31494b', '#22363d', t);
    // Cache every colour used by a road band once for this lighting/biome pair.
    const palette = {
      ground: this.tint(ground, woodland, f),
      groundAlt: this.tint(this.tint('#5a4853', '#2e3042', t), this.tint('#334b4d', '#24383e', t), f),
      shoulder: this.tint('#89767e', '#53566b', t),
      pavement: this.tint('#45414f', '#303648', t),
      pavementAlt: this.tint('#474351', '#32384a', t),
      edge: this.tint('#e5d4cf', '#d5c7d4', t),
      lane: this.tint('#d4c1c0', '#bfb3c3', t),
      water: this.tint('#426471', '#233846', t),
      shore: this.tint('#b08b8d', '#5b5365', t),
      ridgeFar: this.tint('#a2758a', '#473c60', t),
      ridgeMid: this.tint('#745975', '#30324d', t),
      ridgeNear: this.tint(this.tint('#51445e', '#282b43', t), '#283d48', f),
    };
    this.palettes.set(key, palette);
    return palette;
  }

  static random(seed) {
    const value = Math.sin(seed * 81.53 + .42) * 43758.5453;
    return value - Math.floor(value);
  }

  static rect(context, color, x, y, width, height) {
    context.fillStyle = color;
    context.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  }

  static polygon(context, color, points) {
    context.fillStyle = color;
    context.beginPath();
    for (const [x, y] of points) context.lineTo(Math.round(x), Math.round(y));
    context.closePath();
    context.fill();
  }

  static skyLayer(night) {
    if (this.skies.has(night)) return this.skies.get(night);
    const layer = document.createElement('canvas');
    layer.width = 320;
    layer.height = 112;
    const context = layer.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, 0, 112);
    const stops = night
      ? [[0, '#101a35'], [.38, '#282344'], [.72, '#593252'], [1, '#c56e7d']]
      : [[0, '#252541'], [.30, '#63436a'], [.64, '#ba6583'], [.84, '#ef968e'], [1, '#ffd0a1']];
    for (const [position, color] of stops) gradient.addColorStop(position, color);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 320, 112);
    this.skies.set(night, layer);
    return layer;
  }

  static sky(context, scene) {
    const { z, bearing, night, forest, horizon } = scene;
    const key = [Math.round(bearing * 64), Math.round(night * 64), Math.round(forest * 16),
      Math.round(horizon * 2), Math.floor(z / 320)].join(':');
    if (key !== this.backdropKey) {
      if (!this.backdrop) {
        this.backdrop = document.createElement('canvas');
        this.backdrop.width = 320;
        this.backdrop.height = 112;
      }
      this.paintSky(this.backdrop.getContext('2d'), scene);
      this.backdropKey = key;
    }
    context.drawImage(this.backdrop, 0, 0);
  }

  static paintSky(context, { z, bearing, night, forest, horizon }) {
    context.drawImage(this.skyLayer(false), 0, 0);
    context.globalAlpha = night;
    context.drawImage(this.skyLayer(true), 0, 0);
    context.globalAlpha = 1;
    const { random, rect, polygon } = this;
    const colors = this.palette(night, forest);
    const parallax = bearing * 24 + Math.sin(z / 4200) * 3;
    const starLight = Math.max(0, (night - .25) / .75);
    for (let i = 0; starLight > 0 && i < 46; i++) {
      context.globalAlpha = starLight * (.32 + random(i + 95) * .65);
      const x = random(i + 925) * 320 - parallax * .10;
      const y = 5 + random(i + 551) * 58;
      rect(context, '#ffebce', x, y, 1, 1);
      if (i % 19 === 0) rect(context, '#c5d9ed', x, y - 1, 1, 3);
    }
    context.globalAlpha = 1;

    const sunX = Math.round(232 - parallax * .75);
    const sunY = Math.round(58 + night * 37);
    const radius = 28;
    context.globalAlpha = Math.max(0, 1 - night * 1.15);
    for (let row = -radius; row <= radius; row++) {
      if (row > 2 && row % 7 >= 4) continue;
      const half = Math.sqrt(radius ** 2 - row ** 2);
      rect(context, row < -8 ? '#ffe0ad' : row < 10 ? '#ffc399' : '#f79794', sunX - half, sunY + row, half * 2, 1);
    }
    const moonLight = Math.max(0, Math.min(1, (night - .5) / .5));
    if (moonLight > 0) {
      const moonX = Math.round(112 - parallax * .18);
      const moonY = 66 - Math.round(night * 4);
      context.globalAlpha = moonLight * .9;
      for (let row = -6; row <= 6; row++) {
        const half = Math.floor(Math.sqrt(36 - row * row));
        rect(context, '#f2e8d4', moonX - half, moonY + row, half * 2, 1);
      }
      context.globalAlpha = moonLight * .4;
      rect(context, '#cdbfae', moonX - 2, moonY - 2, 2, 2);
      rect(context, '#d6c8b6', moonX + 2, moonY + 2, 2, 1);
      context.globalAlpha = 1;
    }

    // Long, quiet cloud shapes leave the road's vanishing point unobstructed.
    for (let i = 0; i < 6; i++) {
      const x = ((random(i + 67) * 420 - z * .0018 - parallax * .22) % 420 + 420) % 420 - 50;
      const y = 30 + random(i + 85) * 45;
      const width = 24 + random(i + 18) * 43;
      context.globalAlpha = .16 * (1 - night * .65);
      rect(context, i % 2 ? '#ffd1aa' : '#d78b99', x, y, width, 2);
      rect(context, '#f8b5a1', x + width * .23, y - 1, width * .57, 1);
    }
    context.globalAlpha = 1;

    this.ridge(context, parallax * .32, horizon + 2, 23, colors.ridgeFar, 17);
    this.ridge(context, parallax * .64, horizon + 7, 16, colors.ridgeMid, 53);
    // A low, distant harbour distinguishes the open highway from the forest road.
    context.globalAlpha = 1 - forest;
    const cityShift = parallax * .7;
    for (let i = 0; i < 12; i++) {
      const x = 8 + i * 10 - cityShift;
      const height = 4 + random(i + 721) * 14;
      rect(context, '#4b455f', x, horizon + 8 - height, 6 + random(i + 216) * 4, height);
      if (i === 5 || i === 9) rect(context, '#b695a2', x + 3, horizon + 4 - height, 1, 4);
      context.globalAlpha = (1 - forest) * (.26 + night * .64);
      for (let row = 0; row < Math.floor(height / 4); row++) {
        if (i % 3 !== 0) rect(context, '#ffd5a0', x + 2, horizon + 6 - row * 4, 1, 1);
      }
      context.globalAlpha = 1 - forest;
    }
    context.globalAlpha = 1;
    this.ridge(context, parallax, horizon + 13, 8 + forest * 12, colors.ridgeNear, 109);
  }

  static ridge(context, shift, base, height, color, seed) {
    const first = Math.floor(shift / 28);
    const points = [[-40, 112]];
    for (let i = -1; i < 15; i++) {
      const index = first + i;
      points.push([index * 28 - shift, base - height * (.2 + this.random(index + seed) * .8)]);
    }
    points.push([360, 112]);
    this.polygon(context, color, points);
  }

  static coast(context, a, b, coastA, coastB, night, band, forest) {
    if (forest > .98 || (coastA < 0 && coastB < 0)) return;
    context.globalAlpha = 1 - forest;
    const colors = a.scene.colors;
    this.polygon(context, colors.water, [[0, a.y], [coastA, a.y], [coastB, b.y], [0, b.y]]);
    this.polygon(context, colors.shore,
      [[coastA, a.y], [coastA + a.k * 12, a.y], [coastB + b.k * 12, b.y], [coastB, b.y]]);
    const seed = Math.floor(a.z / 10);
    if (band && seed % 3 === 0) {
      context.globalAlpha = (1 - forest) * .18;
      const span = Math.max(0, Math.min(320, coastB - 5));
      const width = Math.min(span * .6, 4 + a.k * 30);
      const left = this.random(seed + 329) * Math.max(0, span - width);
      if (width > 1) this.rect(context, '#d0b0aa', left, b.y, width, 1);
    }
    // A second, cooler set of glints keeps open water alive without a texture loop.
    if (band && seed % 2 === 1) {
      context.globalAlpha = (1 - forest) * .13;
      const span = Math.max(0, Math.min(320, coastB - 12));
      const width = Math.min(span * .35, 3 + a.k * 14);
      const left = this.random(seed + 977) * Math.max(0, span - width);
      if (width > 1) this.rect(context, '#9dbfba', left, b.y, width, 1);
    }
    context.globalAlpha = 1;
  }

  static chevron(context, x, y, k, direction) {
    const { rect, polygon } = this;
    rect(context, '#5b5263', x - k, y - 22 * k, 2 * k, 22 * k);
    rect(context, '#272c3d', x - 10 * k, y - 27 * k, 20 * k, 13 * k);
    rect(context, '#e2ba89', x - 9 * k, y - 26 * k, 18 * k, 11 * k);
    const arrow = (offset) => polygon(context, '#443342', [[x + (offset - direction * 3) * k, y - 25 * k],
      [x + (offset + direction) * k, y - 25 * k], [x + (offset + direction * 5) * k, y - 20.5 * k],
      [x + (offset + direction) * k, y - 16 * k], [x + (offset - direction * 3) * k, y - 16 * k],
      [x + (offset + direction) * k, y - 20.5 * k]]);
    arrow(-4);
    arrow(4);
  }

  static scrub(context, x, y, k, seed, forest) {
    const { polygon, random } = this;
    const size = (4 + random(seed + 45) * 7) * k;
    polygon(context, '#352f40', [[x - size, y], [x - size * .4, y - size * .48],
      [x + size * .4, y - size * .61], [x + size, y]]);
    polygon(context, forest > .5 ? '#53636a' : '#887080', [[x - size * .8, y - k],
      [x - size * .4, y - size * .48], [x + size * .4, y - size * .61], [x + size * .3, y - size * .24]]);
    for (const side of [-1, 1]) {
      polygon(context, forest > .5 ? '#4a6260' : '#786474', [[x + side * size * 1.25, y],
        [x + side * size * 1.7, y - size * .75], [x + side * size * 1.5, y]]);
    }
  }

  static lighthouse(context, x, y, k, night) {
    const { rect, polygon } = this;
    polygon(context, '#343445', [[x - 31 * k, y], [x - 20 * k, y - 8 * k], [x + 19 * k, y - 6 * k], [x + 28 * k, y]]);
    polygon(context, '#c0aaae', [[x - 8 * k, y - 6 * k], [x - 5 * k, y - 56 * k],
      [x + 5 * k, y - 56 * k], [x + 9 * k, y - 6 * k]]);
    polygon(context, '#7b6076', [[x, y - 6 * k], [x + 2 * k, y - 56 * k], [x + 5 * k, y - 56 * k], [x + 9 * k, y - 6 * k]]);
    rect(context, '#7b4c65', x - 7 * k, y - 24 * k, 14 * k, 7 * k);
    rect(context, '#313547', x - 8 * k, y - 61 * k, 16 * k, 7 * k);
    rect(context, '#ffdc9a', x - 5 * k, y - 60 * k, 10 * k, 4 * k);
    polygon(context, '#533e58', [[x - 10 * k, y - 61 * k], [x, y - 68 * k], [x + 10 * k, y - 61 * k]]);
    if (night > .25) {
      context.globalAlpha = night * .12;
      polygon(context, '#ffe7b1', [[x - 5 * k, y - 60 * k], [x - 79 * k, y - 68 * k],
        [x - 79 * k, y - 48 * k], [x - 5 * k, y - 56 * k]]);
      context.globalAlpha = 1;
    }
  }
}
