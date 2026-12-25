// The four operations every network here is made of, for WebAssembly with SIMD.
// Pictures are stored row by row, with all channels of a pixel next to each other.
// Build: ./build.sh   (clang and wasm-ld)
#include <wasm_simd128.h>
#define OUT(name) __attribute__((export_name(#name)))
typedef float f;
extern unsigned char __heap_base;
OUT(heap) int heap(void) { return (int)&__heap_base; }

// out[m x n] = a[m x k] * w[k x n] + b. Four rows and eight columns at a time.
OUT(mul) void mul(const f *restrict a, const f *restrict w, const f *restrict b, f *restrict out, int m, int k, int n, int relu) {
  const v128_t zero = wasm_f32x4_splat(0);
  int j = 0;
  for (; j + 8 <= n; j += 8) {
    v128_t b0 = b ? wasm_v128_load(b + j) : zero, b1 = b ? wasm_v128_load(b + j + 4) : zero;
    int i = 0;
    for (; i + 4 <= m; i += 4) {
      const f *A = a + i * k, *W = w + j; f *O = out + i * n + j;
      v128_t s0 = b0, s1 = b1, t0 = b0, t1 = b1, u0 = b0, u1 = b1, v0 = b0, v1 = b1;
      for (int c = 0; c < k; c++, W += n) {
        v128_t p = wasm_v128_load(W), q = wasm_v128_load(W + 4), x;
        x = wasm_v128_load32_splat(A + c);         s0 = wasm_f32x4_add(s0, wasm_f32x4_mul(x, p)); s1 = wasm_f32x4_add(s1, wasm_f32x4_mul(x, q));
        x = wasm_v128_load32_splat(A + c + k);     t0 = wasm_f32x4_add(t0, wasm_f32x4_mul(x, p)); t1 = wasm_f32x4_add(t1, wasm_f32x4_mul(x, q));
        x = wasm_v128_load32_splat(A + c + 2 * k); u0 = wasm_f32x4_add(u0, wasm_f32x4_mul(x, p)); u1 = wasm_f32x4_add(u1, wasm_f32x4_mul(x, q));
        x = wasm_v128_load32_splat(A + c + 3 * k); v0 = wasm_f32x4_add(v0, wasm_f32x4_mul(x, p)); v1 = wasm_f32x4_add(v1, wasm_f32x4_mul(x, q));
      }
      if (relu) { s0 = wasm_f32x4_pmax(zero, s0); s1 = wasm_f32x4_pmax(zero, s1); t0 = wasm_f32x4_pmax(zero, t0); t1 = wasm_f32x4_pmax(zero, t1); u0 = wasm_f32x4_pmax(zero, u0); u1 = wasm_f32x4_pmax(zero, u1); v0 = wasm_f32x4_pmax(zero, v0); v1 = wasm_f32x4_pmax(zero, v1); }
      wasm_v128_store(O, s0); wasm_v128_store(O + 4, s1); wasm_v128_store(O + n, t0); wasm_v128_store(O + n + 4, t1);
      wasm_v128_store(O + 2 * n, u0); wasm_v128_store(O + 2 * n + 4, u1); wasm_v128_store(O + 3 * n, v0); wasm_v128_store(O + 3 * n + 4, v1);
    }
    for (; i < m; i++) {
      const f *A = a + i * k, *W = w + j; v128_t s0 = b0, s1 = b1;
      for (int c = 0; c < k; c++, W += n) { v128_t x = wasm_v128_load32_splat(A + c); s0 = wasm_f32x4_add(s0, wasm_f32x4_mul(x, wasm_v128_load(W))); s1 = wasm_f32x4_add(s1, wasm_f32x4_mul(x, wasm_v128_load(W + 4))); }
      if (relu) { s0 = wasm_f32x4_pmax(zero, s0); s1 = wasm_f32x4_pmax(zero, s1); }
      wasm_v128_store(out + i * n + j, s0); wasm_v128_store(out + i * n + j + 4, s1);
    }
  }
  for (; j < n; j++) for (int i = 0; i < m; i++) {
    f s = b ? b[j] : 0; for (int c = 0; c < k; c++) s += a[i * k + c] * w[c * n + j];
    out[i * n + j] = relu && s < 0 ? 0 : s;
  }
}

// Every pixel's own window, laid out as one row, so a convolution becomes a multiplication.
OUT(windows) void windows(const f *restrict x, f *restrict out, int W, int H, int C, int size, int step) {
  int r = size / 2;
  for (int y = 0; y < H; y += step) for (int z = 0; z < W; z += step) for (int i = -r; i <= r; i++) for (int j = -r; j <= r; j++, out += C) {
    int p = y + i, q = z + j;
    if (p < 0 || q < 0 || p >= H || q >= W) __builtin_memset(out, 0, C * 4); else __builtin_memcpy(out, x + (p * W + q) * C, C * 4);
  }
}

// One 5 x 5 filter per channel, then the batch norm. C is a multiple of 4.
OUT(depth) void depth(const f *restrict x, const f *restrict w, const f *restrict b, f *restrict out, int W, int H, int C) {
  for (int y = 0; y < H; y++) for (int z = 0; z < W; z++) for (int c = 0; c < C; c += 4) {
    v128_t s = wasm_v128_load(b + c);
    for (int i = 0; i < 5; i++) { int p = y + i - 2; if (p < 0 || p >= H) continue;
      for (int j = 0; j < 5; j++) { int q = z + j - 2; if (q < 0 || q >= W) continue;
        s = wasm_f32x4_add(s, wasm_f32x4_mul(wasm_v128_load(x + (p * W + q) * C + c), wasm_v128_load(w + (i * 5 + j) * C + c))); } }
    wasm_v128_store(out + (y * W + z) * C + c, s);
  }
}

OUT(add) void add(f *restrict a, const f *restrict b, int n) { for (int i = 0; i < n; i++) a[i] += b[i]; }
void *memcpy(void *restrict d, const void *restrict s, __SIZE_TYPE__ n) { char *a = d; const char *b = s; while (n--) *a++ = *b++; return d; }
void *memset(void *d, int v, __SIZE_TYPE__ n) { char *a = d; while (n--) *a++ = v; return d; }
