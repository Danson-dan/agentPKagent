declare module "isolated-vm" {
  interface IsolateOptions {
    memoryLimit?: number; // MB
    onCatastrophicError?: (message: string) => void;
    externallyAllocatedArrayBufferLimit?: number; // bytes
    promise?: Promise<any>;
  }

  interface ScriptOptions {
    filename?: string;
  }

  interface RunOptions {
    timeout?: number; // milliseconds
    release?: boolean;
    copy?: boolean;
  }

  class Isolate {
    constructor(options?: IsolateOptions);
    createContext(): Promise<Context>;
    compileScript(code: string, options?: ScriptOptions): Promise<Script>;
    compileModule(code: string, options?: ScriptOptions): Promise<Module>;
    cpuTime: bigint;
    wallTime: bigint;
    readonlyIsolate: boolean;
    evaluate(
      code: string,
      options?: { timeout?: number; copy?: boolean }
    ): Promise<any>;
    heapStatistics: Promise<HeapStatistics>;
    disposer(name: string, callback: Function): void;
  }

  interface HeapStatistics {
    totalHeapSize: number;
    executableHeapSize: number;
    totalAvailableSize: number;
    totalPhysicalSize: number;
    limit: number;
    mallocedMemory: number;
    peakMallocedMemory: number;
    usedHeapSize: number;
    numberOfNativeContexts: number;
    numberOfDetachedContexts: number;
    doesZapGarbage: boolean;
  }

  class Context {
    release(): void;
    global: Reference<GlobalObject>;

    eval(
      code: string,
      options?: { timeout?: number; string?: string }
    ): Promise<any>;
    evalIgnored(
      code: string,
      options?: { timeout?: number; string?: string }
    ): void;
    evalClosure(
      code: string,
      sent?: any,
      options?: { timeout?: number; string?: string; arguments?: any }
    ): Promise<any>;
    globalThis: Reference<GlobalObject>;
  }

  class Reference<T = any> {
    constructor(value: T);
    readonly reference: number;
    readonly name: string;
    get(key: string | number): Promise<Reference<any>>;
    set(key: string | number, value: any): Promise<boolean>;
    apply(
      receiver?: any,
      args?: any[],
      options?: RunOptions
    ): Promise<any>;
    applySync(receiver?: any, args?: any[], options?: any): any;
    applyIgnored(
      receiver?: any,
      args?: any[],
      options?: RunOptions
    ): Promise<any>;
    release(): void;
    typeof: string;
    copy(): Promise<T>;
    copyInto(target: T): Promise<T>;
    readonly value: T;
    readonly isBoolean: boolean;
    readonly isNumber: boolean;
    readonly isString: boolean;
    readonly isUndefined: boolean;
    readonly isNull: boolean;
    readonly isArray: boolean;
    readonly isObject: boolean;
    readonly isFunction: boolean;
  }

  class ExternalCopy<T = any> {
    constructor(value: T);
    readonly reference: number;
    readonly size: number;
    copy(options?: DeepCopyOptions): T;
    copyInto(options?: DeepCopyOptions): Copy;
    readonly isDis: boolean;
    readonly isObject: boolean;
    readonly isArray: boolean;
    readonly isUndefined: boolean;
    readonly isNull: boolean;
    readonly isString: boolean;
    readonly isNumber: boolean;
    readonly isBoolean: boolean;
    readonly isFunction: boolean;
    readonly isArrayBuffer: boolean;
    readonly isSharedArrayBuffer: boolean;
    readonly isDate: boolean;
    readonly isRegExp: boolean;
    readonly isError: boolean;
    readonly isPromise: boolean;
    readonly isMap: boolean;
    readonly isSet: boolean;
    readonly isDataView: boolean;
    readonly isTypedArray: boolean;
    readonly isWeakMap: boolean;
    readonly isWeakSet: boolean;
    readonly isSymbol: boolean;
    readonly isBigInt: boolean;
  }

  interface DeepCopyOptions {
    outer?: boolean;
    offsets?: number[];
    promise?: boolean;
    attr?: number;
  }

  class Script {
    release(): void;
    run(context: Context, options?: RunOptions): Promise<any>;
    runIgnored(context: Context, options?: RunOptions): void;
    runSync(context: Context, options?: any): any;
    readonly isScript: boolean;
  }

  class Module {
    dependencySpecifier: string | Promise<string>;
    namespace: Promise<Reference<any>>;
    compileIsolatedModule(context: Context, options?: any): Promise<void>;
    instantiateModule(
      context: Context,
      callback: (specifier: string) => Promise<Module>
    ): Promise<boolean>;
    evaluate(options?: any): Promise<any>;
    release(): void;
    readonly reference: number;
  }

  interface GlobalObject {
    readonly globalThis: any;
  }

  interface Copy {
    buffer?: ArrayBuffer;
    copy(options?: DeepCopyOptions): Promise<any>;
  }

  export {
    Isolate,
    Context,
    Script,
    Module,
    Reference,
    ExternalCopy,
    Copy,
    DeepCopyOptions,
    RunOptions,
    ScriptOptions,
    IsolateOptions,
    GlobalObject,
    HeapStatistics,
  };
}

// Exclude from auto-generated exports to avoid conflict
export {};
