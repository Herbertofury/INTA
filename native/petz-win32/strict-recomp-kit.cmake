# Opt-in CMAKE_PROJECT_TOP_LEVEL_INCLUDES for the Petz main-image browser host.
function(inta_petz_static_dispatch)
  if(NOT TARGET recomp_gen OR NOT TARGET recomp_runtime)
    message(FATAL_ERROR "The original recomp-kit translation and runtime must be configured first.")
  endif()
  if(NOT IS_ABSOLUTE "${RECOMP_STRICT_OVERLAY_DIR}" OR
     NOT EXISTS "${RECOMP_STRICT_OVERLAY_DIR}/cpu.cpp" OR
     NOT EXISTS "${RECOMP_STRICT_OVERLAY_DIR}/table.c")
    message(FATAL_ERROR "Set RECOMP_STRICT_OVERLAY_DIR to the output of prepare-strict-aot.py.")
  endif()

  get_target_property(runtime_dir recomp_runtime SOURCE_DIR)
  get_target_property(runtime_sources recomp_runtime SOURCES)
  list(FILTER runtime_sources EXCLUDE REGEX "(^|/)(cpu|interp|thunks)\\.cpp$")
  set(updated_sources)
  foreach(source IN LISTS runtime_sources)
    cmake_path(ABSOLUTE_PATH source BASE_DIRECTORY "${runtime_dir}" OUTPUT_VARIABLE absolute_source)
    list(APPEND updated_sources "${absolute_source}")
  endforeach()
  list(APPEND updated_sources "${RECOMP_STRICT_OVERLAY_DIR}/cpu.cpp")
  set_property(TARGET recomp_runtime PROPERTY SOURCES "${updated_sources}")

  get_target_property(translated_sources recomp_gen SOURCES)
  list(FILTER translated_sources EXCLUDE REGEX "(^|/)table\\.c$")
  list(APPEND translated_sources "${RECOMP_STRICT_OVERLAY_DIR}/table.c")
  set_property(TARGET recomp_gen PROPERTY SOURCES "${translated_sources}")
  target_include_directories(recomp_gen PRIVATE "${CMAKE_CURRENT_FUNCTION_LIST_DIR}")
  get_target_property(gen_path recomp_gen INTERFACE_INCLUDE_DIRECTORIES)
  file(GLOB auxiliary_tables "${gen_path}/aux-*/table.c")
  foreach(table IN LISTS auxiliary_tables)
    cmake_path(GET table PARENT_PATH module_dir)
    cmake_path(GET module_dir FILENAME module_id)
    string(REPLACE "aux-" "recomp_gen_" module_target "${module_id}")
    if(TARGET "${module_target}")
      target_include_directories("${module_target}" PRIVATE "${CMAKE_CURRENT_FUNCTION_LIST_DIR}")
    endif()
  endforeach()

  if(EMSCRIPTEN)
    if(NOT EXISTS "${RECOMP_STRICT_OVERLAY_DIR}/os_posix.cpp" OR
       NOT EXISTS "${RECOMP_STRICT_OVERLAY_DIR}/input.cpp")
      message(FATAL_ERROR "The strict overlay is missing the browser platform or input source.")
    endif()
    get_target_property(platform_dir recomp_platform SOURCE_DIR)
    set_property(TARGET recomp_platform PROPERTY SOURCES
      "${RECOMP_STRICT_OVERLAY_DIR}/os_posix.cpp"
      "${platform_dir}/env.cpp")
    target_include_directories(recomp_platform PRIVATE "${platform_dir}")

    get_target_property(app_sources recomp_app SOURCES)
    list(FILTER app_sources EXCLUDE REGEX "(^|/)input\\.cpp$")
    list(APPEND app_sources "${RECOMP_STRICT_OVERLAY_DIR}/input.cpp")
    if(EXISTS "${RECOMP_STRICT_OVERLAY_DIR}/desktop-present.cpp")
      list(FILTER app_sources EXCLUDE REGEX "(^|/)present\\.cpp$")
      list(APPEND app_sources "${RECOMP_STRICT_OVERLAY_DIR}/desktop-present.cpp")
      target_include_directories(recomp_app PRIVATE "${CMAKE_CURRENT_FUNCTION_LIST_DIR}")
    endif()
    set_property(TARGET recomp_app PROPERTY SOURCES "${app_sources}")
  endif()

endfunction()

cmake_language(DEFER CALL inta_petz_static_dispatch)
