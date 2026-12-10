// Bundled once with esbuild into vendor/shadergradient.bundle.js so the game needs no build step and no internet.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/react';

window.ShaderBG = {
  // el: the element to fill. url: a shadergradient.co/customize link (its settings are read from the query string).
  mount(el, url) {
    const root = createRoot(el);
    root.render(React.createElement(ShaderGradientCanvas,
      { style: { position: 'absolute', inset: 0, width: '100%', height: '100%' }, pixelDensity: 1, fov: 45, pointerEvents: 'none' },
      React.createElement(ShaderGradient, { control: 'query', urlString: url })));
    return { unmount: () => root.unmount() };
  },
};
