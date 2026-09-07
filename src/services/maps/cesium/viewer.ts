/**
 * Cesium Viewer Service
 * Accesses Cesium via window.Cesium (loaded by the <script> tag in index.html).
 * No direct imports from the cesium package — avoids all bundler crawl issues.
 *
 * Hardening:
 *   - validates container is still connected before creating viewer
 *   - credit-bar hide wrapped in try/catch
 *   - no API keys or secrets logged
 *   - terrain upgrade failure is silent (non-fatal)
 */

declare const Cesium: any;

// Read once at module load — never logged
const ION_TOKEN = (import.meta as any).env?.VITE_CESIUM_ION_TOKEN as string | undefined;

export interface ViewerOptions {
  container: HTMLDivElement;
}

export async function createViewer(options: ViewerOptions): Promise<any> {
  const { container } = options;

  if (typeof Cesium === 'undefined') {
    throw new Error('Cesium is not loaded. Ensure /cesium/Cesium.js is accessible.');
  }

  if (!container.isConnected) {
    throw new Error('Cesium container is not attached to the DOM.');
  }

  if (ION_TOKEN) {
    Cesium.Ion.defaultAccessToken = ION_TOKEN;
  }

  const viewer = new Cesium.Viewer(container, {
    imageryProvider: new Cesium.UrlTemplateImageryProvider({
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      subdomains: ['a', 'b', 'c'],
      maximumLevel: 19,
      credit: '© OpenStreetMap contributors',
    }),
    terrainProvider: new Cesium.EllipsoidTerrainProvider(),
    animation:                          false,
    baseLayerPicker:                    false,
    fullscreenButton:                   false,
    geocoder:                           false,
    homeButton:                         false,
    infoBox:                            false,
    sceneModePicker:                    false,
    selectionIndicator:                 false,
    timeline:                           false,
    navigationHelpButton:               false,
    navigationInstructionsInitiallyVisible: false,
    shadows:                            false,
    skyBox:                             false,
    skyAtmosphere:                      false,
  });

  viewer.scene.backgroundColor = Cesium.Color.fromCssColorString('#0f172a');
  viewer.scene.globe.enableLighting      = false;
  viewer.scene.globe.showGroundAtmosphere = false;

  // Hide the default Cesium credit bar — wrapped so it never throws
  try {
    const creditContainer = viewer.creditDisplay?.container as HTMLElement | undefined;
    if (creditContainer) creditContainer.style.display = 'none';
  } catch { /* non-fatal */ }

  // Optional: upgrade to World Terrain if Ion token is present
  if (ION_TOKEN) {
    try {
      const terrain = await Cesium.createWorldTerrainAsync();
      if (!viewer.isDestroyed()) viewer.terrainProvider = terrain;
    } catch {
      // Silently fall back to flat ellipsoid — not a hard failure
    }
  }

  return viewer;
}

export function destroyViewer(viewer: any): void {
  try {
    if (viewer && !viewer.isDestroyed()) viewer.destroy();
  } catch { /* already destroyed */ }
}

export function resizeViewer(viewer: any): void {
  try {
    if (viewer && !viewer.isDestroyed()) {
      viewer.resize();
      viewer.scene.requestRender();
    }
  } catch { /* non-fatal */ }
}
