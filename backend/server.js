const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Estado do sistema
let cartorios = [
    { id: 1, nome: "Cartório A" },
    { id: 2, nome: "Cartório B" },
    { id: 3, nome: "Cartório C" }
];

let fila = [];
let ultimaChamada = null;
let historicoChamadas = [];

// API: Listar cartórios
app.get('/api/cartorios', (req, res) => {
    res.json(cartorios);
});

// API: Adicionar pessoa na fila
app.post('/api/fila', (req, res) => {
    const { nome, cartorioId } = req.body;
    if (!nome || !cartorioId) {
        return res.status(400).json({ error: "Nome e Cartório são obrigatórios" });
    }

    const novaPessoa = {
        id: Date.now(),
        nome,
        cartorioId: parseInt(cartorioId),
        status: "aguardando"
    };

    fila.push(novaPessoa);
    
    // Notificar cartórios que a fila mudou
    io.emit('fila_atualizada', getFilaPorCartorio(cartorioId));
    
    res.status(201).json(novaPessoa);
});

// API: Pegar fila por cartório
app.get('/api/fila/:cartorioId', (req, res) => {
    const cartorioId = parseInt(req.params.cartorioId);
    res.json(getFilaPorCartorio(cartorioId));
});

// Função auxiliar para filtrar fila
function getFilaPorCartorio(cartorioId) {
    return fila.filter(p => p.cartorioId === cartorioId && p.status === "aguardando");
}

// Socket.io: Comunicação em tempo real
io.on('connection', (socket) => {
    console.log('Cliente conectado:', socket.id);

    // Enviar estado inicial para a TV
    socket.emit('estado_inicial', {
        ultimaChamada,
        historicoChamadas
    });

    // Chamar próximo
    socket.on('chamar_proximo', (data) => {
        const { cartorioId } = data;
        const proximo = fila.find(p => p.cartorioId === cartorioId && p.status === "aguardando");
        
        if (proximo) {
            // Confirmar chamada (isso seria o passo de confirmação no mobile)
            socket.emit('confirmar_chamada', proximo);
        } else {
            socket.emit('fila_vazia');
        }
    });

    // Confirmar e disparar para a TV
    socket.on('confirmar_chamada_final', (pessoaId) => {
        const index = fila.findIndex(p => p.id === pessoaId);
        if (index !== -1) {
            const pessoa = fila[index];
            pessoa.status = "chamado";
            
            const cartorio = cartorios.find(c => c.id === pessoa.cartorioId);
            
            ultimaChamada = {
                ...pessoa,
                nomeCartorio: cartorio.nome
            };

            // Adicionar ao histórico (limitar a 5)
            historicoChamadas.unshift(ultimaChamada);
            if (historicoChamadas.length > 6) { // 1 atual + 5 no histórico
                historicoChamadas.pop();
            }

            // Notificar todos
            io.emit('nova_chamada', ultimaChamada);
            io.emit('historico_atualizado', historicoChamadas);
            io.emit('fila_atualizada', getFilaPorCartorio(pessoa.cartorioId));
        }
    });

    socket.on('disconnect', () => {
        console.log('Cliente desconectado');
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
});
