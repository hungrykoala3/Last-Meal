/* background.js — the moving ShaderGradient behind the onboarding questions.
   vendor/shadergradient.bundle.js is ShaderGradient + React + three.js bundled into one file,
   so it runs offline from Live Server with no build step and no hosting.
   To change the look: design it at shadergradient.co/customize and paste the new link below.
   It runs only while the questions are on screen, so it does not slow down the hand tracking.
*/
const SHADER_URL = 'https://shadergradient.co/customize?animate=on&axesHelper=off&brightness=1.5&cAzimuthAngle=250&cDistance=1.5&cPolarAngle=140&cameraZoom=12.49&color1=%23809bd6&color2=%23006500&color3=%23005d00&destination=onCanvas&embedMode=off&envPreset=city&format=gif&fov=45&frameRate=10&gizmoHelper=hide&grain=on&lightType=3d&pixelDensity=1&positionX=0&positionY=0&positionZ=0&range=disabled&rangeEnd=40&rangeStart=0&reflection=0.5&rotationX=0&rotationY=0&rotationZ=140&shader=defaults&type=sphere&uAmplitude=7&uDensity=0.8&uFrequency=5.5&uSpeed=0.3&uStrength=0.4&uTime=0&wireframe=false';

let shaderBG = null;
function startShaderBackground() {
  const el = document.getElementById('shader-background');
  if (shaderBG || !el || !window.ShaderBG) return;      // already running, or the bundle didn't load (navy shows instead)
  try { shaderBG = ShaderBG.mount(el, SHADER_URL); } catch (e) { console.warn('[background] gradient failed, keeping navy', e); }
}
function stopShaderBackground() {
  if (!shaderBG) return;
  try { shaderBG.unmount(); } catch (e) { /* already gone */ }
  shaderBG = null;
}
