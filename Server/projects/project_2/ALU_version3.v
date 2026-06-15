module gate_set(
    input [3:0] a,
    input [3:0] b,
    output [3:0] nor_line,
    output [3:0] nand_line,
    output [3:0] xor_line
);
    nor n0(nor_line[0], a[0], b[0]);
    nor n1(nor_line[1], a[1], b[1]);
    nor n2(nor_line[2], a[2], b[2]);
    nor n3(nor_line[3], a[3], b[3]);

    nand d0(nand_line[0], a[0], b[0]);
    nand d1(nand_line[1], a[1], b[1]);
    nand d2(nand_line[2], a[2], b[2]);
    nand d3(nand_line[3], a[3], b[3]);

    xor x0(xor_line[0], a[0], b[0]);
    xor x1(xor_line[1], a[1], b[1]);
    xor x2(xor_line[2], a[2], b[2]);
    xor x3(xor_line[3], a[3], b[3]);
endmodule

module number_set(
    input [3:0] a,
    input [3:0] b,
    input [2:0] operation,
    output reg [3:0] low_part,
    output reg [3:0] high_part,
    output reg carry_bit
);
    reg [4:0] add_pack;
    reg [4:0] wide_a;
    reg [4:0] wide_b;
    reg [4:0] wide_out;
    reg [3:0] abs_a;
    reg [3:0] abs_b;
    reg [7:0] raw_mul;
    reg [7:0] mul_out;

    always @(*) begin
        add_pack = 5'b00000;
        wide_a = {a[3], a};
        wide_b = {b[3], b};
        wide_out = 5'b00000;
        abs_a = 4'b0000;
        abs_b = 4'b0000;
        raw_mul = 8'b00000000;
        mul_out = 8'b00000000;
        low_part = 4'b0000;
        high_part = 4'b0000;
        carry_bit = 1'b0;

        if (operation == 3'b011) begin
            add_pack = {1'b0, a} + {1'b0, b};
            low_part = add_pack[3:0];
            carry_bit = add_pack[4];
        end else if (operation == 3'b100) begin
            wide_out = wide_a + wide_b;
            low_part = wide_out[3:0];
        end else if (operation == 3'b101) begin
            wide_out = wide_a - wide_b;
            low_part = wide_out[3:0];
        end else if (operation == 3'b110) begin
            if (b[0] == 1'b1) begin
                raw_mul = raw_mul + {4'b0000, a};
            end
            if (b[1] == 1'b1) begin
                raw_mul = raw_mul + ({4'b0000, a} << 1);
            end
            if (b[2] == 1'b1) begin
                raw_mul = raw_mul + ({4'b0000, a} << 2);
            end
            if (b[3] == 1'b1) begin
                raw_mul = raw_mul + ({4'b0000, a} << 3);
            end
            low_part = raw_mul[3:0];
            high_part = raw_mul[7:4];
        end else if (operation == 3'b111) begin
            if (a[3] == 1'b1) begin
                abs_a = (~a) + 4'b0001;
            end else begin
                abs_a = a;
            end
            if (b[3] == 1'b1) begin
                abs_b = (~b) + 4'b0001;
            end else begin
                abs_b = b;
            end
            if (abs_b[0] == 1'b1) begin
                raw_mul = raw_mul + {4'b0000, abs_a};
            end
            if (abs_b[1] == 1'b1) begin
                raw_mul = raw_mul + ({4'b0000, abs_a} << 1);
            end
            if (abs_b[2] == 1'b1) begin
                raw_mul = raw_mul + ({4'b0000, abs_a} << 2);
            end
            if (abs_b[3] == 1'b1) begin
                raw_mul = raw_mul + ({4'b0000, abs_a} << 3);
            end
            if ((a[3] ^ b[3]) == 1'b1) begin
                mul_out = (~raw_mul) + 8'b00000001;
            end else begin
                mul_out = raw_mul;
            end
            low_part = mul_out[3:0];
            high_part = mul_out[7:4];
        end
    end
endmodule

module ALU(
    input [3:0] A,
    input [3:0] B,
    input [2:0] operation,
    output [3:0] X,
    output [3:0] Y,
    output C
);
    wire [3:0] nor_word;
    wire [3:0] nand_word;
    wire [3:0] xor_word;
    wire [3:0] logic_word;
    wire [3:0] low_word;
    wire [3:0] high_word;
    wire carry_word;
    wire logic_pick;
    wire mult_pick;

    gate_set gates(A, B, nor_word, nand_word, xor_word);
    number_set nums(A, B, operation, low_word, high_word, carry_word);

    assign logic_pick = (operation == 3'b000) || (operation == 3'b001) || (operation == 3'b010);
    assign mult_pick = operation[2] && operation[1];

    assign logic_word = (operation == 3'b000) ? nor_word :
                        (operation == 3'b001) ? nand_word :
                        (operation == 3'b010) ? xor_word :
                                               4'b0000;

    assign X = logic_pick ? logic_word : low_word;
    assign Y = mult_pick ? high_word : 4'b0000;
    assign C = (operation == 3'b011) ? carry_word : 1'b0;
endmodule
