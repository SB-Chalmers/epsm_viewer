// SPDX-License-Identifier: MIT
/** Plain metric scene values. Physical interpretation belongs to the producer. */
export type Vec3 = [number, number, number];
export type Vec2 = [number, number];
export interface SceneMetadata extends Record<string, unknown> {
  storey?: number;
  surface_type?: string;
  zone_kind?: string;
  annotations?: string[];
}
export interface SceneObject {
  id: string;
  name: string;
  kind: string;
  vertices: Vec3[];
  holes: Vec3[][];
  metadata: SceneMetadata;
  normal?: Vec3;
  parent?: string | null;
  area_m2?: number;
  net_area_m2?: number;
  boundary?: string | null;
  zone?: string | null;
  construction_name?: string;
  layers?: Record<string, unknown>[];
  construction_report?: Record<string, unknown>;
  epjson?: {surface_type?: string; [key: string]: unknown};
}
export interface FootprintGeometry {
  type: string;
  coordinates: Vec2[][] | Vec2[][][];
}
export interface Preparation {
  source_geometry?: FootprintGeometry;
  cleaned_geometry?: FootprintGeometry;
  edge_lineage?: {changed?: boolean; start: Vec2; end: Vec2}[];
}
export interface SceneReport extends Record<string, unknown> {
  geometry_only?: boolean;
  origin_m?: Vec2;
  orientation_deg?: number;
  /**
   * Zones by name; attic and basement zones name their kind and whether they are heated.
   * A zone whose use comes from a zone-use assignment, such as stacked use zoning,
   * names that assignment's source and occupancy category in zone_use.
   */
  zones?: Record<string, {
    conditioned?: boolean; physical_zone_kind?: string;
    zone_use?: {source: string; occupancy_category?: string};
  }>;
  internal_mass?: {
    name: string; zone: string; part_id: string; storey?: number; vertices: Vec3[][];
  }[];
}
export interface Scene {
  schema: 'epsm.scene/1';
  units: 'm';
  up_axis: 'Z';
  objects: SceneObject[];
  report: SceneReport;
  diagnostics: Record<string, unknown>;
  preparation: Preparation | null;
  internal_mass: Record<string, unknown>;
  [key: string]: unknown;
}
export interface RenderObject extends SceneObject {
  triangles: number[];
  normal: Vec3;
  construction_report: Record<string, unknown>;
  epjson: {surface_type?: string; [key: string]: unknown};
}
export interface RenderScene extends Scene {objects: RenderObject[]}
export interface Selection {
  objectId: string;
  name: string;
  kind: string;
  metadata: Readonly<SceneMetadata>;
  /** The object's result while colourByValue is active; value is null when it has none. */
  result?: {value: number | null; label?: string; unit?: string};
}
export interface ViewerOptions {
  onSelect?: (selection: Selection | null) => void;
  /** CSS height of the embedded viewer. Default: 600px. */
  height?: string;
}
/**
 * The scene API shared by every host: the npm module (Studio, browser pages) and
 * the notebook widget, which maps its synchronized state onto these methods.
 */
export interface ViewerHandle {
  /** Replace the scene. The camera view, filters and still-valid colours and selection are kept. */
  setScene(scene: Scene): void;
  /** Select an object by ID, or clear the selection with null. Unknown IDs throw RangeError. */
  select(objectId: string | null): void;
  /**
   * Colour objects by ID with hex colours such as '#d7301f'. Objects not listed
   * keep their default colour; null restores every default. Unknown IDs or
   * malformed colours throw before anything changes.
   */
  colourBy(colours: Readonly<Record<string, string>> | null): void;
  /**
   * Colour objects by a numeric result on one light-to-dark scale and show a
   * legend. Keys are object IDs, or the metadata field named by options.key,
   * such as 'building_id'. Building objects without a value turn grey. Fix
   * options.range to compare packages on one scale. colourBy(null) clears it;
   * a new scene is recoloured from the same values.
   * @throws {TypeError} A value is not finite or the range is invalid.
   */
  colourByValue(values: Readonly<Record<string, number>>, options?: import('./scale.js').ValueOptions): void;
  /** Fit the camera to the building, or to the building and its context. */
  fit(includeContext?: boolean): void;
  dispose(): void;
}
