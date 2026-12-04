#include <emscripten/emscripten.h>
#include "swephexp.h"

static double result[15];
static char error[AS_MAXCH];

EMSCRIPTEN_KEEPALIVE
const char *ephemeris_version(void) {
    static char version[AS_MAXCH];
    return swe_version(version);
}

EMSCRIPTEN_KEEPALIVE
void ephemeris_init(void) {
    swe_set_ephe_path("/ephe");
}

EMSCRIPTEN_KEEPALIVE
double ephemeris_julian_day(int year, int month, int day, double hour) {
    return swe_julday(year, month, day, hour, SE_GREG_CAL);
}

EMSCRIPTEN_KEEPALIVE
const char *ephemeris_error(void) {
    return error;
}

EMSCRIPTEN_KEEPALIVE
const double *ephemeris_position(double jd, int body) {
    error[0] = '\0';
    int flags = swe_calc_ut(jd, body, SEFLG_SWIEPH | SEFLG_SPEED, result, error);
    if (flags < 0 || !(flags & SEFLG_SWIEPH)) return 0;
    return result;
}

EMSCRIPTEN_KEEPALIVE
const double *ephemeris_houses(double jd, double latitude, double longitude, int system) {
    double cusps[13], angles[10];
    if (swe_houses(jd, latitude, longitude, system, cusps, angles) < 0) return 0;
    for (int house = 1; house <= 12; house++) result[house - 1] = cusps[house];
    result[12] = angles[SE_ASC];
    result[13] = angles[SE_MC];
    result[14] = angles[SE_VERTEX];
    return result;
}

EMSCRIPTEN_KEEPALIVE
int ephemeris_daytime(double jd, double latitude, double longitude) {
    double sun[6], horizon[3], point[3] = {longitude, latitude, 0};
    error[0] = '\0';
    int flags = swe_calc_ut(jd, SE_SUN, SEFLG_SWIEPH, sun, error);
    if (flags < 0 || !(flags & SEFLG_SWIEPH)) return -1;
    swe_azalt(jd, SE_ECL2HOR, point, 0, 0, sun, horizon);
    return horizon[1] >= 0;
}
