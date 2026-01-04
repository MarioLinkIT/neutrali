import { default as _n } from '../resources/js/neutralino';

declare global {
  const NeutralinoC: typeof _n;

  declare const DATA_LOCATION : string;

  declare module '*.css' {
    const content: CSSStyleSheet;
    export default content;
  }

  declare module '*.png' {
    const value: string;
    export default value;
  }

  declare module '*.jpg' {
    const value: string;
    export default value;
  }

  declare module '*.jpeg' {
    const value: string;
    export default value;
  }

  declare module '*.gif' {
    const value: string;
    export default value;
  }

  declare module '*.svg' {
    const value: string;
    export default value;
  }
}