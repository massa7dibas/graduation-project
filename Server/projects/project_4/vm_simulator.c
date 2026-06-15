#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <inttypes.h>

#define PAGE_SIZE 8192u
#define OFFSET_BITS 13u
#define OFFSET_MASK (PAGE_SIZE - 1u)
#define TOTAL_FRAMES 2048u
#define TLB_SIZE 6

typedef struct {
    uint32_t page_number;
    uint32_t frame_number;
    int valid;
    uint64_t last_used;
} TLBEntry;

static uint32_t page_table_lookup(uint32_t page_number) {
    return (3u * page_number + 7u) % TOTAL_FRAMES;
}

static int tlb_find(TLBEntry tlb[], uint32_t page_number, uint64_t now, uint32_t *frame_number_out) {
    for (int i = 0; i < TLB_SIZE; i++) {
        if (tlb[i].valid && tlb[i].page_number == page_number) {
            tlb[i].last_used = now;
            *frame_number_out = tlb[i].frame_number;
            return 1;
        }
    }
    return 0;
}

static void tlb_insert_or_update(TLBEntry tlb[], uint32_t page_number, uint32_t frame_number, uint64_t now) {
    for (int i = 0; i < TLB_SIZE; i++) {
        if (tlb[i].valid && tlb[i].page_number == page_number) {
            tlb[i].frame_number = frame_number;
            tlb[i].last_used = now;
            return;
        }
    }

    int empty_index = -1;
    for (int i = 0; i < TLB_SIZE; i++) {
        if (!tlb[i].valid) {
            empty_index = i;
            break;
        }
    }

    int target = empty_index;
    if (target == -1) {
        target = 0;
        for (int i = 1; i < TLB_SIZE; i++) {
            if (tlb[i].last_used < tlb[target].last_used) {
                target = i;
            }
        }
    }

    tlb[target].valid = 1;
    tlb[target].page_number = page_number;
    tlb[target].frame_number = frame_number;
    tlb[target].last_used = now;
}

int main(int argc, char *argv[]) {
    if (argc != 2) {
        fprintf(stderr, "Usage: %s <addresses_file>\n", argv[0]);
        return 1;
    }

    FILE *fp = fopen(argv[1], "r");
    if (!fp) {
        perror("Failed to open input file");
        return 1;
    }

    TLBEntry tlb[TLB_SIZE] = {0};
    uint64_t access_counter = 0;
    uint64_t tlb_hits = 0;
    uint64_t tlb_misses = 0;
    uint64_t total_addresses = 0;

    char line[512];
    while (fgets(line, sizeof(line), fp) != NULL) {
        char *p = line;
        char *endptr = NULL;

        while (*p == ' ' || *p == '\t' || *p == '\n' || *p == '\r') {
            p++;
        }
        if (*p == '\0' || *p == '#') {
            continue;
        }

        uint64_t parsed = strtoull(p, &endptr, 10);
        if (p == endptr) {
            continue;
        }
        if (parsed > UINT32_MAX) {
            fprintf(stderr, "Warning: address out of 32-bit range skipped: %s", line);
            continue;
        }

        uint32_t virtual_address = (uint32_t)parsed;
        access_counter++;
        total_addresses++;

        uint32_t page_number = virtual_address >> OFFSET_BITS;
        uint32_t offset = virtual_address & OFFSET_MASK;

        uint32_t frame_number;
        int hit = tlb_find(tlb, page_number, access_counter, &frame_number);

        if (hit) {
            tlb_hits++;
        } else {
            tlb_misses++;
            frame_number = page_table_lookup(page_number);
            tlb_insert_or_update(tlb, page_number, frame_number, access_counter);
        }

        uint32_t physical_address = frame_number * PAGE_SIZE + offset;

        printf("Virtual address: %u\n", virtual_address);
        printf("Page number: %u\n", page_number);
        printf("Offset: %u\n", offset);
        printf("TLB: %s\n", hit ? "Hit" : "Miss");
        printf("Frame number: %u\n", frame_number);
        printf("Physical address: %u\n", physical_address);
        printf("------------------------------\n");
    }

    fclose(fp);

    printf("Summary:\n");
    printf("Total addresses translated: %llu\n", (unsigned long long)total_addresses);
    printf("TLB Hits: %llu\n", (unsigned long long)tlb_hits);
    printf("TLB Misses: %llu\n", (unsigned long long)tlb_misses);
    if (total_addresses > 0) {
        double hit_rate = (double)tlb_hits * 100.0 / (double)total_addresses;
        double miss_rate = (double)tlb_misses * 100.0 / (double)total_addresses;
        printf("TLB Hit Rate: %.2f%%\n", hit_rate);
        printf("TLB Miss Rate: %.2f%%\n", miss_rate);
    }

    return 0;
}
