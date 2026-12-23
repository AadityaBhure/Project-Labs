/* TypeScript 6 ships WebGPU's types but not these flag constants, which browsers provide. */
declare const GPUBufferUsage: Record<'MAP_READ' | 'COPY_SRC' | 'COPY_DST' | 'INDEX' | 'VERTEX' | 'UNIFORM' | 'STORAGE' | 'QUERY_RESOLVE', number>
declare const GPUTextureUsage: Record<'STORAGE_BINDING' | 'TEXTURE_BINDING' | 'RENDER_ATTACHMENT', number>
declare const GPUShaderStage: Record<'VERTEX' | 'FRAGMENT' | 'COMPUTE', number>
declare const GPUMapMode: Record<'READ' | 'WRITE', number>
