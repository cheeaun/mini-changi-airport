// Move deterministic instance motion into the vertex shader. Keep the
// static instance buffer and update one time uniform on the CPU.
export function animateInstances(
  shader,
  { declarations, uniforms = {}, body },
) {
  for (const [name, value] of Object.entries(uniforms))
    shader.uniforms[name] = value
  const main = 'void main() {'
  if (!shader.vertexShader.includes(main))
    throw new TypeError('Vertex shader has no main')
  shader.vertexShader =
    declarations +
    '\n' +
    shader.vertexShader.replace(
      main,
      `${main}
  mat4 instanceBase = instanceMatrix;
#define instanceMatrix animatedMatrix
  mat4 animatedMatrix;
  {
${body}
  }
`,
    )
}
