declare module 'citeproc' {
  export interface Item {
    id: string;
    type: string;
    [property: string]: unknown;
  }
  class Engine {
    constructor(
      system: { retrieveLocale: (lang: string) => string; retrieveItem: (id: string) => Item },
      style: string,
      lang?: string,
    );
    updateItems(items: string[]): void;
    makeBibliography(): [metadata: unknown, entries: string[]] | false;
  }
  const Citeproc: { Engine: typeof Engine };
  export default Citeproc;
}
