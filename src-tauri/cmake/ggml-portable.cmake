# Injected before whisper.cpp's project() via CMAKE_PROJECT_INCLUDE_BEFORE (see .cargo/config.toml).
# Build for a fixed x64 baseline (AVX2, every x64 CPU since 2013) instead of "whatever the build machine has",
# so a release built on a CI runner with AVX-512 still runs on friends' PCs.
if(CMAKE_HOST_WIN32)
  set(GGML_NATIVE OFF CACHE BOOL "" FORCE)
  set(GGML_AVX ON CACHE BOOL "" FORCE)
  set(GGML_AVX2 ON CACHE BOOL "" FORCE)
  set(GGML_FMA ON CACHE BOOL "" FORCE)
  set(GGML_F16C ON CACHE BOOL "" FORCE)
  set(GGML_BMI2 ON CACHE BOOL "" FORCE)
endif()
