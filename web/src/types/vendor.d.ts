// d3 ships without types. The app only uses these three parts of it, whose
// types are installed (@types/d3-array, @types/d3-scale, @types/d3-shape).
declare module 'd3' {
  export * from 'd3-array';
  export * from 'd3-scale';
  export * from 'd3-shape';
}
