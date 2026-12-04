#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include "swephexp.h"

static double normalize(double angle) {
    return swe_degnorm(angle);
}

static void angle(const char *name, int item, double value) {
    printf("angle\t%s\t%d\t%.17g\n", name, item, normalize(value));
}

static void label(const char *name, int item, int value) {
    printf("label\t%s\t%d\t%d\n", name, item, value);
}

static int house_number(double longitude, const double cusps[13]) {
    for (int house = 1; house <= 12; house++) {
        int next = house % 12 + 1;
        if (normalize(longitude - cusps[house]) < normalize(cusps[next] - cusps[house])) {
            return house;
        }
    }
    return 0;
}

static int orb_class(double left, double right, double base, double tight, double loose) {
    double separation = normalize(left - right);
    double difference = fabs(fmin(separation, 360.0 - separation) - base);
    return difference <= tight ? 2 : difference <= loose ? 1 : 0;
}

int main(int argc, char **argv) {
    if (argc != 2) return EXIT_FAILURE;
    char version[AS_MAXCH];
    puts(swe_version(version));
    swe_set_ephe_path(argv[1]);

    /* Test both sides of the 1800/2400 file epochs and several locations. */
    const int dates[][5] = {
        {1799, 12, 30, 0, 0}, {1799, 12, 31, 23, 59}, {1800, 1, 1, 0, 0}, {1800, 1, 2, 0, 0},
        {2000, 1, 1, 12, 0}, {2026, 12, 3, 3, 30},
        {2399, 12, 30, 0, 0}, {2399, 12, 31, 23, 59}, {2400, 1, 1, 0, 0}, {2400, 1, 2, 0, 0}
    };
    const double sites[][2] = {{35.6864, 139.6917}, {-33.87, 151.21}, {0.0, -0.5}};
    const int systems[] = {'P', 'C', 'R', 'K', 'S', 'W'};
    const double aspects[] = {0, 30, 36, 40, 45, 360.0/7, 60, 72, 90, 120, 135, 144, 150, 180};
    const int broad[] = {1, 0, 0, 0, 1, 0, 1, 1, 1, 1, 0, 0, 0, 1};

    for (int sample = 0; sample < (int)(sizeof(dates) / sizeof(dates[0])); sample++) {
        const int *date = dates[sample];
        label("sample", 0, sample);
        double jd = swe_julday(date[0], date[1], date[2],
            date[3] + date[4] / 60.0, SE_GREG_CAL);
        int count = date[0] < 2100 ? 11 : 10;
        double longitude[11];
        for (int body = 0; body < count; body++) {
            const int id = body < 10 ? body : SE_AST_OFFSET + 433;
            double value[6];
            char error[AS_MAXCH] = {0};
            int flags = swe_calc_ut(jd, id, SEFLG_SWIEPH | SEFLG_SPEED, value, error);
            if (flags < 0 || (flags & SEFLG_SWIEPH) == 0) {
                fprintf(stderr, "sample %d body %d: %s\n", sample, id, error);
                return EXIT_FAILURE;
            }
            longitude[body] = normalize(value[0]);
            angle("longitude", id, longitude[body]);
            label("sign", id, (int)(longitude[body] / 30));
            label("sign-minute", id, (int)(fmod(longitude[body], 30) * 60));
            label("sabian", id, (int)fmod(longitude[body], 30) + 1);
            label("retrograde", id, value[3] < 0);
        }
        for (int left = 0; left < count; left++) {
            for (int right = left + 1; right < count; right++) {
                for (int aspect = 0; aspect < 14; aspect++) {
                    double tight = right < 10 ? (broad[aspect] ? 3 : 2) : 1;
                    double loose = right < 10 ? (broad[aspect] ? 5 : 4) : (broad[aspect] ? 3 : 2);
                    label("aspect", (left * 11 + right) * 14 + aspect,
                        orb_class(longitude[left], longitude[right], aspects[aspect], tight, loose));
                }
            }
        }
        for (int site = 0; site < 3; site++) {
            for (int system = 0; system < 6; system++) {
                double cusps[13], angles[10];
                int mode = systems[system];
                label("site-system", site, mode);
                if (swe_houses(jd, sites[site][0], sites[site][1],
                    system < 4 ? mode : 'E', cusps, angles) < 0) return EXIT_FAILURE;
                if (system >= 4) {
                    double start = system == 4 ? longitude[0] : floor(longitude[0] / 30) * 30;
                    for (int house = 1; house <= 12; house++) {
                        cusps[house] = normalize(start + (house - 1) * 30);
                    }
                }
                angle("asc", site, angles[SE_ASC]);
                angle("mc", site, angles[SE_MC]);
                for (int house = 1; house <= 12; house++) angle("cusp", house, cusps[house]);
                for (int body = 0; body < count; body++) {
                    label("house", body, house_number(longitude[body], cusps));
                }
            }
        }
        double polar_cusps[13], polar_angles[10];
        int polar = swe_houses(jd, 75.0, 0.0, 'P', polar_cusps, polar_angles);
        if (polar >= 0) return EXIT_FAILURE;
        label("polar-placidus-rejected", 0, polar);
    }
    swe_close();
    return EXIT_SUCCESS;
}
