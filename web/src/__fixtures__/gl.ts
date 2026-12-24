/** A graphics card for unit tests: it draws nothing, and remembers what it was asked. */
export interface FakeGl {
  gl: WebGL2RenderingContext;
  /** every call so far, in order: the function and what it was given; constants are their own names */
  calls: readonly (readonly [name: string, ...args: unknown[]])[];
  /** how many times a function was called */
  count: (name: string) => number;
  /** what a uniform was last set to */
  uniform: (name: string) => unknown;
  /** objects made and not freed yet: buffers, textures, programs… */
  alive: () => number;
}

/** `answers` replaces what the given functions return; all others return a new object when they make one. */
export function fakeGl(answers: Readonly<Record<string, (...args: never[]) => unknown>> = {}): FakeGl {
  const calls: [string, ...unknown[]][] = [];
  const uniforms = new Map<string, unknown>();
  const made = new Set<unknown>();
  const known: Record<string, (...args: never[]) => unknown> = {
    getUniformLocation: (_program: unknown, name: string) => name,
    getProgramParameter: () => true,
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    getParameter: () => 16384,
    isContextLost: () => false,
    ...answers,
  };
  const gl = new Proxy({} as Record<string, unknown>, {
    get: (_, name: string) => {
      if (name === name.toUpperCase()) return name;
      return (...args: unknown[]) => {
        calls.push([name, ...args]);
        if (/^uniform/.test(name)) uniforms.set(args[0] as string, args.length > 2 ? args.slice(1) : args[1]);
        if (/^delete/.test(name)) made.delete(args[0]);
        const answer = known[name];
        if (answer) return answer(...(args as never[]));
        if (!/^create/.test(name)) return undefined;
        const object = {};
        made.add(object);
        return object;
      };
    },
  });
  return {
    gl: gl as unknown as WebGL2RenderingContext,
    calls,
    count: (name) => calls.filter(([called]) => called === name).length,
    uniform: (name) => uniforms.get(name),
    alive: () => made.size,
  };
}
